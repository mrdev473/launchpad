"use client";

import { useEffect, useMemo, useState } from "react";
import { formatEther, formatUnits, parseEther, parseUnits, type Address } from "viem";
import { useAccount, useBalance, usePublicClient, useReadContract, useWriteContract } from "wagmi";
import { memeTokenAbi, permit2Abi } from "@/lib/evm/abi";
import { evmLinks, robinhood } from "@/lib/evm/chain";
import { applySlippage, encodeV4Swap, erc20ApproveAbi, PERMIT2, poolKeyFor, UNIVERSAL_ROUTER, universalRouterAbi, V4_QUOTER, v4QuoterAbi } from "@/lib/evm/swap";
import { fmtNum, fmtUsd } from "@/lib/format";
import { EvmConnectButton } from "@/components/connect-button";

type Side = "buy" | "sell";
type Phase = null | "approving" | "signing" | "confirming";

const ETH_QUICK = [0.005, 0.01, 0.05, 0.1];
const PCT_QUICK = [25, 50, 75, 100];
const SLIPPAGES = [100, 300, 500, 1000];
const MAX_UINT160 = (1n << 160n) - 1n;

function useDebounced<T>(value: T, ms: number): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

function friendlyEvmError(e: unknown): string {
  const m = (e as { shortMessage?: string; message?: string })?.shortMessage ?? (e as Error)?.message ?? String(e);
  if (/user rejected|denied/i.test(m)) return "You cancelled in your wallet.";
  if (/insufficient funds/i.test(m)) return "Not enough ETH on Robinhood Chain for this trade plus gas.";
  if (/V4TooLittleReceived|TooLittleReceived|slippage/i.test(m)) return "Price moved more than your slippage. Try again or raise slippage.";
  if (/deadline/i.test(m)) return "The transaction took too long. Try again.";
  return m.length > 160 ? m.slice(0, 160) + "…" : m;
}

/** Buy / sell a Robinhood Chain coin on its Uniswap v4 pool, from the coin page. */
export function EvmTradeBox({ token, symbol, decimals = 18, ethUsd }: { token: Address; symbol: string; decimals?: number; ethUsd: number }) {
  const { address, isConnected, chainId } = useAccount();
  const client = usePublicClient({ chainId: robinhood.chainId });
  const { writeContractAsync } = useWriteContract();
  const onChain = isConnected && chainId === robinhood.chainId;

  const [side, setSide] = useState<Side>("buy");
  const [amount, setAmount] = useState("");
  const [slippage, setSlippage] = useState(300);
  const [showSlippage, setShowSlippage] = useState(false);
  const [phase, setPhase] = useState<Phase>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ hash: string; text: string } | null>(null);

  const amountNum = Number(amount) || 0;
  const debounced = useDebounced(amountNum, 300);
  const amountIn = useMemo(() => {
    try {
      return debounced > 0 ? (side === "buy" ? parseEther(String(debounced)) : parseUnits(String(debounced), decimals)) : 0n;
    } catch {
      return 0n;
    }
  }, [debounced, side, decimals]);

  const eth = useBalance({ address, chainId: robinhood.chainId, query: { enabled: Boolean(address), refetchInterval: 15_000 } });
  const tok = useReadContract({ address: token, abi: memeTokenAbi, functionName: "balanceOf", args: address ? [address] : undefined, chainId: robinhood.chainId, query: { enabled: Boolean(address), refetchInterval: 15_000 } });
  const ethBalance = eth.data ? Number(formatEther(eth.data.value)) : null;
  const tokenBalance = tok.data !== undefined ? Number(formatUnits(tok.data, decimals)) : null;

  const poolKey = useMemo(() => poolKeyFor(token), [token]);
  const quote = useReadContract({
    address: V4_QUOTER,
    abi: v4QuoterAbi,
    functionName: "quoteExactInputSingle",
    args: [{ poolKey, zeroForOne: side === "buy", exactAmount: amountIn, hookData: "0x" }],
    chainId: robinhood.chainId,
    query: { enabled: amountIn > 0n, refetchInterval: 8_000, retry: false },
  });
  const amountOut = quote.data?.[0] ?? null;
  const receive = amountOut !== null ? Number(side === "buy" ? formatUnits(amountOut, decimals) : formatEther(amountOut)) : null;
  const busy = phase !== null;

  const trade = async () => {
    if (!address || !client || amountIn <= 0n || amountOut === null) return;
    setError(null);
    setDone(null);
    try {
      const minOut = applySlippage(amountOut, slippage);
      if (side === "sell") {
        // Permit2 pair: token → Permit2 (once), Permit2 → Universal Router (per amount, 30-day expiry).
        const allowance = await client.readContract({ address: token, abi: erc20ApproveAbi, functionName: "allowance", args: [address, PERMIT2] });
        if (allowance < amountIn) {
          setPhase("approving");
          const h = await writeContractAsync({ address: token, abi: erc20ApproveAbi, functionName: "approve", args: [PERMIT2, (1n << 256n) - 1n], chainId: robinhood.chainId });
          await client.waitForTransactionReceipt({ hash: h, timeout: 120_000 });
        }
        const [p2Amount, p2Exp] = await client.readContract({ address: PERMIT2, abi: permit2Abi, functionName: "allowance", args: [address, token, UNIVERSAL_ROUTER] });
        const now = Math.floor(Date.now() / 1000);
        if (p2Amount < amountIn || p2Exp <= now + 60) {
          setPhase("approving");
          const h = await writeContractAsync({ address: PERMIT2, abi: permit2Abi, functionName: "approve", args: [token, UNIVERSAL_ROUTER, MAX_UINT160, now + 30 * 86_400], chainId: robinhood.chainId });
          await client.waitForTransactionReceipt({ hash: h, timeout: 120_000 });
        }
      }
      const call = encodeV4Swap({ poolKey, zeroForOne: side === "buy", amountIn, minAmountOut: minOut, deadlineSec: Math.floor(Date.now() / 1000) + 600 });
      setPhase("signing");
      const hash = await writeContractAsync({ address: UNIVERSAL_ROUTER, abi: universalRouterAbi, functionName: "execute", args: [call.commands, call.inputs, call.deadline], value: call.value, chainId: robinhood.chainId });
      setPhase("confirming");
      const receipt = await client.waitForTransactionReceipt({ hash, timeout: 120_000 });
      if (receipt.status !== "success") throw new Error("The swap reverted on-chain.");
      setDone({ hash, text: side === "buy" ? `Bought ≈ ${fmtNum(receive ?? 0)} $${symbol}` : `Sold for ≈ ${(receive ?? 0).toFixed(5)} ETH` });
      setAmount("");
      setPhase(null);
      eth.refetch();
      tok.refetch();
      window.dispatchEvent(new CustomEvent("coinfast:trade", { detail: { mint: token, sig: hash } }));
    } catch (e) {
      setPhase(null);
      setError(friendlyEvmError(e));
    }
  };

  const setPct = (pct: number) => {
    if (side === "buy") {
      if (ethBalance === null) return;
      const usable = Math.max(0, ethBalance - 0.0005);
      setAmount(((usable * pct) / 100).toFixed(5).replace(/\.?0+$/, ""));
    } else {
      if (tokenBalance === null) return;
      setAmount(((tokenBalance * pct) / 100).toFixed(4).replace(/\.?0+$/, ""));
    }
  };

  const payLabel = side === "buy" ? "ETH" : `$${symbol}`;
  const receiveLabel = side === "buy" ? `$${symbol}` : "ETH";
  const balance = side === "buy" ? ethBalance : tokenBalance;
  const insufficient = balance !== null && amountNum > balance;
  const quoteFailed = amountIn > 0n && quote.isError;

  return (
    <div className="card p-3 sm:p-4">
      <div className="grid grid-cols-2 rounded-xl bg-white/[0.04] p-1">
        {(["buy", "sell"] as Side[]).map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => {
              setSide(s);
              setAmount("");
              setError(null);
              setDone(null);
            }}
            className={`h-10 rounded-lg text-sm font-bold capitalize transition-colors ${side === s ? (s === "buy" ? "bg-accent text-[#04170c]" : "bg-danger text-black") : "text-zinc-400 hover:text-zinc-100"}`}
          >
            {s}
          </button>
        ))}
      </div>

      <div className="mt-3 rounded-xl border border-white/[0.08] bg-black/30 p-3">
        <div className="flex items-center justify-between text-[11px] text-zinc-500">
          <span className="font-mono uppercase tracking-wider">You pay</span>
          <button type="button" className="hover:text-zinc-300" onClick={() => setPct(100)} disabled={balance === null}>
            Balance · {balance === null ? "—" : side === "buy" ? `${balance.toFixed(4)} ETH` : fmtNum(balance)}
          </button>
        </div>
        <div className="mt-1 flex items-center gap-2">
          <input
            className="min-w-0 flex-1 bg-transparent font-mono text-2xl font-bold text-zinc-100 outline-none placeholder:text-zinc-700"
            inputMode="decimal"
            placeholder="0"
            value={amount}
            disabled={busy}
            onChange={(e) => setAmount(e.target.value.replace(/[^0-9.]/g, ""))}
          />
          <span className="chip !px-2.5 !py-1 font-mono !text-xs font-bold !text-zinc-200">{payLabel}</span>
        </div>
      </div>

      <div className="mt-2 grid grid-cols-4 gap-1.5">
        {side === "buy"
          ? ETH_QUICK.map((v) => (
              <button key={v} type="button" disabled={busy} onClick={() => setAmount(String(v))} className="chip justify-center !py-1.5 font-mono !text-xs">
                {v}
              </button>
            ))
          : PCT_QUICK.map((v) => (
              <button key={v} type="button" disabled={busy || tokenBalance === null} onClick={() => setPct(v)} className="chip justify-center !py-1.5 font-mono !text-xs">
                {v}%
              </button>
            ))}
      </div>

      <div className="mt-2 rounded-xl border border-white/[0.08] bg-black/30 p-3">
        <p className="font-mono text-[11px] uppercase tracking-wider text-zinc-500">You receive</p>
        <div className="mt-1 flex items-center gap-2">
          <p className="min-w-0 flex-1 truncate font-mono text-2xl font-bold text-zinc-100">
            {amountIn > 0n && receive === null && !quoteFailed ? <span className="text-zinc-600">…</span> : <>≈ {receive === null ? "0" : side === "buy" ? fmtNum(receive) : receive.toFixed(5)}</>}
          </p>
          <span className="chip !px-2.5 !py-1 font-mono !text-xs font-bold !text-zinc-200">{receiveLabel}</span>
        </div>
        {receive !== null && amountNum > 0 && ethUsd > 0 && (
          <p className="mt-1 text-[11px] text-zinc-500">{side === "buy" ? fmtUsd(amountNum * ethUsd) : fmtUsd(receive * ethUsd)}</p>
        )}
        {quoteFailed && <p className="mt-1 text-[11px] text-warn">No quote for that amount — the pool may be too thin.</p>}
      </div>

      <div className="mt-2 flex items-center justify-between text-[11px] text-zinc-500">
        <span>slippage</span>
        <button type="button" className="font-mono hover:text-zinc-300" onClick={() => setShowSlippage((v) => !v)}>
          {(slippage / 100).toFixed(slippage % 100 ? 1 : 0)}% ⚙
        </button>
      </div>
      {showSlippage && (
        <div className="mt-1.5 grid grid-cols-4 gap-1.5">
          {SLIPPAGES.map((bps) => (
            <button key={bps} type="button" onClick={() => setSlippage(bps)} className={`chip justify-center !py-1.5 font-mono !text-xs ${slippage === bps ? "chip-active" : ""}`}>
              {bps / 100}%
            </button>
          ))}
        </div>
      )}

      {error && <p className="mt-3 rounded-lg border border-danger/30 bg-danger/10 px-3 py-2 text-xs text-red-300">{error}</p>}
      {done && (
        <p className="mt-3 rounded-lg border border-accent/30 bg-accent/10 px-3 py-2 text-xs text-zinc-200">
          {done.text}.{" "}
          <a className="text-accent underline-offset-2 hover:underline" href={evmLinks.tx(done.hash)} target="_blank" rel="noopener noreferrer">View</a>
        </p>
      )}

      {!onChain ? (
        <EvmConnectButton className="mt-3 !h-12 w-full !text-[15px]" />
      ) : (
        <button
          type="button"
          disabled={busy || amountNum <= 0 || insufficient || amountOut === null}
          onClick={trade}
          className={`mt-3 h-12 w-full text-[15px] ${side === "buy" ? "btn-primary" : "btn-secondary !border-danger/40 !text-red-200"}`}
        >
          {phase === "approving" ? "Approve in your wallet…" : phase === "signing" ? "Confirm in your wallet…" : phase === "confirming" ? "Confirming…" : insufficient ? `Not enough ${payLabel}` : side === "buy" ? `Buy $${symbol}` : `Sell $${symbol}`}
        </button>
      )}
      <p className="mt-2 text-center text-[10px] text-zinc-600">Uniswap v4 on Robinhood Chain · {"1% pool fee to the creator"}</p>
    </div>
  );
}
