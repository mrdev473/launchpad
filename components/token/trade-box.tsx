"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { useWalletModal } from "@solana/wallet-adapter-react-ui";
import { LAMPORTS_PER_SOL, PublicKey } from "@solana/web3.js";
import { TOKEN_PROGRAM_ID, TOKEN_2022_PROGRAM_ID } from "@solana/spl-token";
import { poolStateFromJson, quoteBuy, quoteSell, rawAmount, uiAmount, type CurvePoolStateJson } from "@/lib/curve/math";
import { LAUNCHLAB_PLATFORM_ID } from "@/lib/curve/params";
import { fmtNum, fmtUsd } from "@/lib/format";
import { friendlyTxError, sendWithWallet } from "@/lib/send";
import { jupiterQuote, jupiterSwapTx } from "@/lib/trade/jupiter";
import { SOL_MINT } from "@/lib/quotes/list";
import type { TokenState } from "@/lib/token-data";
import { useNetwork } from "@/components/solana-providers";

type Side = "buy" | "sell";
type Phase = null | "quoting" | "building" | "signing" | "confirming";

const SOL_QUICK = [0.1, 0.5, 1, 2];
const PCT_QUICK = [25, 50, 75, 100];

/** Quick-buy amounts for a non-SOL quote: roughly $10 / $50 / $100 / $250 worth, rounded to a tidy number. */
function quickAmounts(quoteUsd: number): number[] {
  if (!(quoteUsd > 0)) return [1, 5, 10, 25];
  return [10, 50, 100, 250].map((usd) => {
    const raw = usd / quoteUsd;
    const mag = 10 ** Math.floor(Math.log10(raw));
    const nice = [1, 2, 5, 10].find((n) => n * mag >= raw) ?? 10;
    return Number((nice * mag).toPrecision(2));
  });
}
function fmtQ(v: number, decimals: number): string {
  return v.toLocaleString("en-US", { maximumFractionDigits: v >= 1000 ? 0 : v >= 1 ? Math.min(decimals, 3) : Math.min(decimals, 6) });
}
const SLIPPAGES = [100, 300, 500, 1000];

export type TradeState = TokenState & { pool?: CurvePoolStateJson; fees?: { protocolFeeRate: string; platformFeeRate: string; creatorFeeRate: string } };

/** Buy / sell straight from the coin page. Curve trades are built locally; graduated coins go through Jupiter. */
export function TradeBox({ mint, symbol, decimals, initial }: { mint: string; symbol: string; decimals: number; initial: TradeState }) {
  const { connection } = useConnection();
  const wallet = useWallet();
  const { setVisible: openWalletModal } = useWalletModal();
  const { network } = useNetwork();

  const [side, setSide] = useState<Side>("buy");
  const [amount, setAmount] = useState("");
  const [slippage, setSlippage] = useState(300);
  const [showSlippage, setShowSlippage] = useState(false);
  const [state, setState] = useState<TradeState>(initial);
  const [solBalance, setSolBalance] = useState<number | null>(null);
  const [tokenBalance, setTokenBalance] = useState<number | null>(null);
  const [phase, setPhase] = useState<Phase>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ sig: string; text: string } | null>(null);
  const [jupOut, setJupOut] = useState<{ out: bigint; impact: number } | null>(null);

  const graduated = state.status === 2;
  const owner = wallet.publicKey;
  const quoteMint = state.quoteMint ?? SOL_MINT;
  const isSolQuote = quoteMint === SOL_MINT;
  const quoteDecimals = state.quoteDecimals ?? 9;
  const quoteSymbol = state.quoteSymbol ?? "SOL";
  const quoteUsd = state.quoteUsd ?? state.solUsd;

  // Live pool state every 6 s (prices move with every trade).
  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const res = await fetch(`/api/tokens/${mint}/state`, { cache: "no-store" });
        if (res.ok) {
          const data = (await res.json()) as TradeState;
          if (!cancelled) setState(data);
        }
      } catch {
        /* keep last */
      }
    };
    const id = setInterval(load, 6_000);
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, [mint]);

  // Balances.
  const refreshBalances = useCallback(async () => {
    // Always yield first so the effect below never sets state synchronously.
    await Promise.resolve();
    if (!owner) {
      setSolBalance(null);
      setTokenBalance(null);
      return;
    }
    try {
      const sumAccounts = async (m: string) => {
        const [a, b] = await Promise.all([
          connection.getParsedTokenAccountsByOwner(owner, { mint: new PublicKey(m), programId: TOKEN_PROGRAM_ID }).catch(() => ({ value: [] })),
          connection.getParsedTokenAccountsByOwner(owner, { mint: new PublicKey(m), programId: TOKEN_2022_PROGRAM_ID }).catch(() => ({ value: [] })),
        ]);
        return [...a.value, ...b.value].reduce((s, acc) => s + Number((acc.account.data as { parsed?: { info?: { tokenAmount?: { uiAmount?: number } } } }).parsed?.info?.tokenAmount?.uiAmount ?? 0), 0);
      };
      const [pay, total] = await Promise.all([
        isSolQuote ? connection.getBalance(owner).then((l) => l / LAMPORTS_PER_SOL) : sumAccounts(quoteMint),
        sumAccounts(mint),
      ]);
      setSolBalance(pay);
      setTokenBalance(total);
    } catch {
      /* ignore */
    }
  }, [connection, owner, mint, quoteMint, isSolQuote]);
  useEffect(() => {
    const t = setTimeout(() => void refreshBalances(), 0);
    return () => clearTimeout(t);
  }, [refreshBalances]);

  const amountNum = Number(amount) || 0;

  // Curve quote (instant, from the pool state) …
  const curveQuote = useMemo(() => {
    if (graduated || !state.pool || !state.fees || amountNum <= 0) return null;
    try {
      const pool = poolStateFromJson(state.pool);
      const fees = { protocolFeeRate: BigInt(state.fees.protocolFeeRate), platformFeeRate: BigInt(state.fees.platformFeeRate), creatorFeeRate: BigInt(state.fees.creatorFeeRate), shareFeeRate: 0n };
      if (side === "buy") {
        const q = quoteBuy(pool, rawAmount(amountNum, quoteDecimals), fees, slippage);
        return { out: uiAmount(q.amountOut, decimals), minOut: q.minAmountOut, inRaw: q.amountIn, impact: q.priceImpactBps / 100, fee: uiAmount(q.fees.total, quoteDecimals), capped: q.cappedByRemaining };
      }
      const q = quoteSell(pool, rawAmount(amountNum, decimals), fees, slippage);
      return { out: uiAmount(q.amountOut, quoteDecimals), minOut: q.minAmountOut, inRaw: q.amountIn, impact: q.priceImpactBps / 100, fee: uiAmount(q.fees.total, quoteDecimals), capped: false };
    } catch {
      return null;
    }
  }, [graduated, state.pool, state.fees, amountNum, side, slippage, decimals, quoteDecimals]);

  // … or a Jupiter quote after graduation (debounced).
  useEffect(() => {
    let cancelled = false;
    const t = setTimeout(async () => {
      if (!graduated || amountNum <= 0) {
        setJupOut(null);
        return;
      }
      try {
        const q = await jupiterQuote({
          inputMint: side === "buy" ? quoteMint : mint,
          outputMint: side === "buy" ? mint : quoteMint,
          amount: rawAmount(amountNum, side === "buy" ? quoteDecimals : decimals),
          slippageBps: slippage,
        });
        if (!cancelled) setJupOut({ out: BigInt(q.outAmount), impact: Number(q.priceImpactPct) * 100 });
      } catch {
        if (!cancelled) setJupOut(null);
      }
    }, 350);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [graduated, amountNum, side, slippage, mint, decimals, quoteMint, quoteDecimals]);

  const receive = graduated ? (jupOut ? uiAmount(jupOut.out, side === "buy" ? decimals : quoteDecimals) : null) : curveQuote?.out ?? null;
  const impact = graduated ? jupOut?.impact ?? null : curveQuote?.impact ?? null;
  const busy = phase !== null;

  const trade = async () => {
    if (!owner || amountNum <= 0) return;
    setError(null);
    setDone(null);
    try {
      setPhase("building");
      let tx;
      if (graduated) {
        setPhase("quoting");
        const q = await jupiterQuote({
          inputMint: side === "buy" ? quoteMint : mint,
          outputMint: side === "buy" ? mint : quoteMint,
          amount: rawAmount(amountNum, side === "buy" ? quoteDecimals : decimals),
          slippageBps: slippage,
        });
        setPhase("building");
        tx = await jupiterSwapTx(q, owner.toBase58());
      } else {
        if (!curveQuote) throw new Error("Enter an amount first.");
        const { LaunchLabProvider } = await import("@/lib/curve/launchlab");
        const provider = new LaunchLabProvider(network, LAUNCHLAB_PLATFORM_ID);
        const quoteProgram = state.quoteProgram === "token2022" ? TOKEN_2022_PROGRAM_ID : TOKEN_PROGRAM_ID;
        const params = {
          connection, owner, mint: new PublicKey(mint), amountIn: curveQuote.inRaw, minAmountOut: curveQuote.minOut,
          ...(isSolQuote ? {} : { quote: { mint: new PublicKey(quoteMint), program: quoteProgram } }),
        };
        tx = (side === "buy" ? await provider.buyTx(params) : await provider.sellTx(params)).transaction;
      }
      setPhase("signing");
      const sig = await sendWithWallet({
        connection,
        wallet: { publicKey: owner, signTransaction: wallet.signTransaction, sendTransaction: wallet.sendTransaction },
        transaction: tx,
        onSent: () => setPhase("confirming"),
        errorLabel: side === "buy" ? "Buy failed" : "Sell failed",
      });
      setDone({ sig, text: side === "buy" ? `Bought ≈ ${fmtNum(receive ?? 0)} $${symbol}` : `Sold for ≈ ${fmtQ(receive ?? 0, quoteDecimals)} ${quoteSymbol}` });
      setAmount("");
      setPhase(null);
      refreshBalances();
      window.dispatchEvent(new CustomEvent("coinfast:trade", { detail: { mint, sig } }));
    } catch (e) {
      setPhase(null);
      setError(friendlyTxError(e));
    }
  };

  const setPct = (pct: number) => {
    if (side === "buy") {
      if (solBalance === null) return;
      const usable = Math.max(0, isSolQuote ? solBalance - 0.01 : solBalance);
      setAmount(((usable * pct) / 100).toFixed(Math.min(quoteDecimals, 4)).replace(/\.?0+$/, ""));
    } else {
      if (tokenBalance === null) return;
      setAmount(((tokenBalance * pct) / 100).toFixed(Math.min(decimals, 6)).replace(/\.?0+$/, ""));
    }
  };

  const payLabel = side === "buy" ? quoteSymbol : `$${symbol}`;
  const receiveLabel = side === "buy" ? `$${symbol}` : quoteSymbol;
  const quick = isSolQuote ? SOL_QUICK : quickAmounts(quoteUsd);
  const balance = side === "buy" ? solBalance : tokenBalance;
  const insufficient = balance !== null && amountNum > balance;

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
            Balance · {balance === null ? "—" : side === "buy" ? `${fmtQ(balance, quoteDecimals)} ${quoteSymbol}` : fmtNum(balance)}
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
          ? quick.map((v) => (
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
            {amountNum > 0 && receive === null && graduated ? <span className="text-zinc-600">…</span> : <>≈ {receive === null ? "0" : side === "buy" ? fmtNum(receive) : fmtQ(receive, quoteDecimals)}</>}
          </p>
          <span className="chip !px-2.5 !py-1 font-mono !text-xs font-bold !text-zinc-200">{receiveLabel}</span>
        </div>
        {receive !== null && amountNum > 0 && (
          <p className="mt-1 text-[11px] text-zinc-500">
            {side === "buy" ? fmtUsd(amountNum * quoteUsd) : fmtUsd(receive * quoteUsd)}
            {impact !== null && impact > 1 ? <span className={impact > 10 ? "text-danger" : "text-warn"}> · {impact.toFixed(1)}% price impact</span> : null}
            {curveQuote?.capped && <span className="text-warn"> · this buy finishes the curve</span>}
          </p>
        )}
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
          <a className="text-accent underline-offset-2 hover:underline" href={`https://solscan.io/tx/${done.sig}`} target="_blank" rel="noopener noreferrer">View</a>
        </p>
      )}

      {!wallet.connected ? (
        <button type="button" onClick={() => openWalletModal(true)} className="btn-primary mt-3 h-12 w-full text-[15px]">
          Connect wallet to trade
        </button>
      ) : (
        <button
          type="button"
          disabled={busy || amountNum <= 0 || insufficient || (graduated ? jupOut === null : curveQuote === null)}
          onClick={trade}
          className={`mt-3 h-12 w-full text-[15px] ${side === "buy" ? "btn-primary" : "btn-secondary !border-danger/40 !text-red-200"}`}
        >
          {phase === "quoting" || phase === "building"
            ? "Preparing…"
            : phase === "signing"
              ? "Approve in your wallet…"
              : phase === "confirming"
                ? "Confirming…"
                : insufficient
                  ? `Not enough ${payLabel}`
                  : side === "buy"
                    ? `Buy $${symbol}`
                    : `Sell $${symbol}`}
        </button>
      )}
      <p className="mt-2 text-center text-[10px] text-zinc-600">
        {graduated ? "Routed through Jupiter · 0.25% pool fee" : "1% fee: 0.25% Raydium · 0.50% CoinFast · 0.25% creator"}
      </p>
    </div>
  );
}
