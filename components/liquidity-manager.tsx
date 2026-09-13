"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { useWalletModal } from "@solana/wallet-adapter-react-ui";
import { PublicKey } from "@solana/web3.js";
import {
  findPoolPosition,
  withdrawCpmmLiquidity,
  type PoolPosition,
} from "@/lib/pool";
import { formatRaw } from "@/lib/amount";
import { explorerUrl } from "@/lib/network";
import { useNetwork } from "./solana-providers";
import { usePickerTokens } from "./use-picker-tokens";

const FEE_WALLET = process.env.NEXT_PUBLIC_FEE_WALLET;
/** Optional service fee for withdrawing liquidity (default: free). */
const WITHDRAW_FEE_SOL = Number(process.env.NEXT_PUBLIC_WITHDRAW_FEE_SOL ?? 0);

type Phase =
  | { step: "idle" }
  | { step: "building" }
  | { step: "signing" }
  | { step: "confirming" }
  | { step: "done"; txId: string; tokenOut: string; solOut: string }
  | { step: "error"; message: string };

const PCT_PRESETS = [25, 50, 75, 100] as const;

export function LiquidityManager() {
  const { connection } = useConnection();
  const { publicKey, sendTransaction, connected } = useWallet();
  const { setVisible: openWalletModal } = useWalletModal();
  const { network } = useNetwork();
  const searchParams = useSearchParams();

  const launches = usePickerTokens();
  const [mintInput, setMintInput] = useState(searchParams.get("mint") ?? "");
  const [position, setPosition] = useState<PoolPosition | null>(null);
  const [lookup, setLookup] = useState<"idle" | "loading" | "notfound" | "error">(
    "idle"
  );
  const [pct, setPct] = useState(100);
  const [phase, setPhase] = useState<Phase>({ step: "idle" });

  const mintValid = useMemo(() => {
    try {
      new PublicKey(mintInput.trim());
      return true;
    } catch {
      return false;
    }
  }, [mintInput]);

  const selectedLaunch = launches.find((l) => l.mint === mintInput.trim());

  // One key per (mint, wallet) pair to look up. When it changes, reset the
  // dependent state during render (React's "adjusting state when a prop
  // changes" pattern) so the effect below only does the async work.
  const lookupKey =
    mintValid && publicKey ? `${mintInput.trim()}:${publicKey.toBase58()}` : null;
  const [seenKey, setSeenKey] = useState(lookupKey);
  if (seenKey !== lookupKey) {
    setSeenKey(lookupKey);
    setPosition(null);
    setPhase({ step: "idle" });
    setLookup(lookupKey ? "loading" : "idle");
  }

  // Find the pool + the wallet's LP position whenever the key changes.
  useEffect(() => {
    if (!lookupKey || !publicKey) return;
    let cancelled = false;
    (async () => {
      try {
        const pos = await findPoolPosition({
          connection,
          owner: publicKey,
          network,
          mint: mintInput.trim(),
        });
        if (cancelled) return;
        setPosition(pos);
        setLookup(pos ? "idle" : "notfound");
      } catch {
        if (!cancelled) setLookup("error");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [lookupKey, mintInput, publicKey, connection, network]);

  const hasStake = position !== null && position.lpBalance > 0n;

  // Withdrawal preview: the user's pro-rata share of both reserves.
  const withdrawLp = position
    ? (position.lpBalance * BigInt(pct)) / 100n
    : 0n;
  const tokenOut =
    position && position.lpSupply > 0n
      ? (position.tokenReserve * withdrawLp) / position.lpSupply
      : 0n;
  const solOut =
    position && position.lpSupply > 0n
      ? (position.solReserve * withdrawLp) / position.lpSupply
      : 0n;
  const sharePct =
    position && position.lpSupply > 0n
      ? Number((position.lpBalance * 10000n) / position.lpSupply) / 100
      : 0;

  const busy =
    phase.step === "building" ||
    phase.step === "signing" ||
    phase.step === "confirming";

  const withdraw = useCallback(async () => {
    if (!publicKey || !position || withdrawLp <= 0n) return;
    try {
      setPhase({ step: "building" });
      const { txId } = await withdrawCpmmLiquidity({
        connection,
        owner: publicKey,
        sendTransaction: async (tx) => {
          setPhase({ step: "signing" });
          const sig = await sendTransaction(tx, connection);
          setPhase({ step: "confirming" });
          return sig;
        },
        network,
        poolId: position.poolId,
        lpAmount: withdrawLp,
        fee:
          FEE_WALLET && WITHDRAW_FEE_SOL > 0
            ? { recipient: new PublicKey(FEE_WALLET), sol: WITHDRAW_FEE_SOL }
            : undefined,
      });
      setPhase({
        step: "done",
        txId,
        tokenOut: formatRaw(tokenOut, position.tokenDecimals),
        solOut: formatRaw(solOut, 9),
      });
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      setPhase({
        step: "error",
        message: /reject|cancel|declin/i.test(message)
          ? "You declined the transaction in your wallet."
          : message,
      });
    }
  }, [
    publicKey,
    sendTransaction,
    position,
    withdrawLp,
    tokenOut,
    solOut,
    connection,
    network,
  ]);

  if (phase.step === "done") {
    return (
      <div className="rounded-2xl border border-accent/20 bg-gradient-to-b from-[#0d110e] to-[#090b0a] p-8 text-center shadow-[inset_0_1px_0_rgba(255,255,255,0.05),0_24px_60px_-24px_rgba(0,0,0,0.9)]">
        <div className="mx-auto grid size-16 place-items-center rounded-full bg-accent/15 text-3xl ring-1 ring-accent/40">
          💸
        </div>
        <h2 className="mt-4 text-2xl font-bold">Liquidity withdrawn</h2>
        <p className="mt-1 text-sm text-zinc-400">
          Your share is back in your wallet — roughly{" "}
          <span className="font-mono text-zinc-200">{phase.tokenOut}</span>{" "}
          {selectedLaunch ? `$${selectedLaunch.symbol}` : "tokens"} and{" "}
          <span className="font-mono text-zinc-200">{phase.solOut}</span> SOL.
        </p>
        <div className="mt-5 flex flex-wrap justify-center gap-3 text-sm">
          <a
            className="btn-secondary px-5 py-2 text-sm"
            href={explorerUrl(`tx/${phase.txId}`, network)}
            target="_blank"
            rel="noopener noreferrer"
          >
            Transaction ↗
          </a>
        </div>
      </div>
    );
  }

  return (
    <div className="rounded-2xl border border-white/[0.08] bg-gradient-to-b from-[#0d110e] to-[#090b0a] p-5 shadow-[inset_0_1px_0_rgba(255,255,255,0.05),0_24px_60px_-24px_rgba(0,0,0,0.9)] sm:p-6">
      <div className="grid gap-5">
        {/* Token picker */}
        <div className="grid gap-2">
          <span className="text-sm font-medium text-zinc-300">
            Which coin&apos;s pool?
          </span>
          {launches.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {launches.map((l) => (
                <button
                  key={l.mint}
                  type="button"
                  onClick={() => setMintInput(l.mint)}
                  className={`flex items-center gap-2 rounded-full border px-3 py-1.5 text-sm transition-colors ${
                    mintInput.trim() === l.mint
                      ? "border-accent/60 bg-accent/10 text-zinc-100"
                      : "border-white/10 bg-white/[0.03] text-zinc-400 hover:text-zinc-200"
                  }`}
                >
                  {l.image ? (
                    /* eslint-disable-next-line @next/next/no-img-element */
                    <img
                      src={l.image}
                      alt=""
                      className="size-5 rounded-full object-cover"
                    />
                  ) : (
                    <span className="grid size-5 place-items-center rounded-full bg-white/10 text-[10px] font-bold text-zinc-300">
                      {l.symbol.slice(0, 1)}
                    </span>
                  )}
                  <span className="font-mono font-bold">${l.symbol}</span>
                </button>
              ))}
            </div>
          )}
          <input
            className="field-input font-mono"
            placeholder={
              launches.length
                ? "…or paste a mint address"
                : "Paste your token's mint address"
            }
            value={mintInput}
            onChange={(e) => setMintInput(e.target.value)}
          />
          {lookup === "loading" && (
            <p className="text-xs text-zinc-500">Looking up the pool…</p>
          )}
          {lookup === "notfound" && (
            <p className="text-xs text-zinc-500">
              No SOL pool found for this token — create one in the other tab.
            </p>
          )}
          {lookup === "error" && (
            <p className="text-xs text-red-300">
              Couldn&apos;t reach the network to look up the pool. Try again in
              a moment.
            </p>
          )}
          {position !== null && !hasStake && (
            <p className="text-xs text-zinc-500">
              Pool found, but this wallet holds no LP tokens for it.
            </p>
          )}
        </div>

        {hasStake && position && (
          <>
            {/* Position summary */}
            <dl className="grid gap-1.5 rounded-lg border border-white/10 bg-white/[0.02] p-4 text-sm">
              <div className="flex justify-between">
                <dt className="text-zinc-500">Your share of the pool</dt>
                <dd className="font-mono font-medium">{sharePct.toFixed(2)}%</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-zinc-500">
                  Pooled {selectedLaunch ? `$${selectedLaunch.symbol}` : "tokens"}
                </dt>
                <dd className="font-mono font-medium">
                  {formatRaw(
                    (position.tokenReserve * position.lpBalance) /
                      position.lpSupply,
                    position.tokenDecimals
                  )}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-zinc-500">Pooled SOL</dt>
                <dd className="font-mono font-medium">
                  {formatRaw(
                    (position.solReserve * position.lpBalance) /
                      position.lpSupply,
                    9
                  )}
                </dd>
              </div>
            </dl>

            {/* Amount selector */}
            <div className="grid gap-2">
              <span className="flex items-baseline justify-between text-sm font-medium text-zinc-300">
                Amount to withdraw
                <span className="font-mono text-accent">{pct}%</span>
              </span>
              <input
                type="range"
                min={1}
                max={100}
                value={pct}
                onChange={(e) => setPct(Number(e.target.value))}
                className="w-full accent-[#00e57a]"
              />
              <div className="flex gap-2">
                {PCT_PRESETS.map((v) => (
                  <button
                    key={v}
                    type="button"
                    onClick={() => setPct(v)}
                    className={`flex-1 rounded-md border px-2 py-1 text-[11px] font-semibold transition-colors ${
                      pct === v
                        ? "border-accent/60 bg-accent/10 text-accent"
                        : "border-white/10 bg-white/[0.06] text-zinc-300 hover:border-accent/40 hover:text-accent"
                    }`}
                  >
                    {v === 100 ? "Max" : `${v}%`}
                  </button>
                ))}
              </div>
            </div>

            {/* Withdrawal preview */}
            <dl className="grid gap-1.5 rounded-lg border border-white/10 bg-white/[0.02] p-4 text-sm">
              <div className="flex justify-between">
                <dt className="text-zinc-500">
                  You receive{" "}
                  {selectedLaunch ? `$${selectedLaunch.symbol}` : "tokens"}
                </dt>
                <dd className="font-mono font-medium">
                  ~{formatRaw(tokenOut, position.tokenDecimals)}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-zinc-500">You receive SOL</dt>
                <dd className="font-mono font-medium">~{formatRaw(solOut, 9)}</dd>
              </div>
              {WITHDRAW_FEE_SOL > 0 && (
                <div className="flex justify-between">
                  <dt className="text-zinc-500">Service fee</dt>
                  <dd className="font-mono font-medium text-pos">
                    {WITHDRAW_FEE_SOL} SOL
                  </dd>
                </div>
              )}
            </dl>

            {pct === 100 && (
              <p className="rounded-lg border border-amber-500/20 bg-amber-500/[0.06] px-4 py-2.5 text-xs text-amber-200/90">
                Withdrawing 100% empties the pool&apos;s market — your coin
                becomes untradable until someone adds liquidity again, and
                traders will see it as a rug. Consider leaving some in.
              </p>
            )}
          </>
        )}

        {phase.step === "error" && (
          <p className="rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300">
            {phase.message}
          </p>
        )}

        {connected ? (
          <button
            type="button"
            disabled={!hasStake || withdrawLp <= 0n || busy}
            onClick={withdraw}
            className="btn-primary h-11 text-sm"
          >
            {phase.step === "building"
              ? "Building transaction…"
              : phase.step === "signing"
                ? "Approve in your wallet…"
                : phase.step === "confirming"
                  ? "Confirming on Solana…"
                  : hasStake
                    ? `Withdraw ${pct}% of my liquidity`
                    : "Withdraw liquidity"}
          </button>
        ) : (
          <button
            type="button"
            onClick={() => openWalletModal(true)}
            className="btn-primary h-11 text-sm"
          >
            Connect wallet
          </button>
        )}

        <p className="text-center text-xs text-zinc-600">
          Burns your LP tokens and returns both sides of the pair to your
          wallet. Signed in your own wallet — we never touch your funds.
        </p>
      </div>
    </div>
  );
}
