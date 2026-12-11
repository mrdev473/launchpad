"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useWallet } from "@solana/wallet-adapter-react";
import { PublicKey } from "@solana/web3.js";
import { useConnectWallet } from "@/components/mobile-wallet-button";
import { useNetwork } from "@/components/solana-providers";
import { usePickerTokens } from "@/components/use-picker-tokens";
import { explorerUrl } from "@/lib/network";
import {
  fakeSolanaSignature,
  formatSimSol,
  formatSimTokens,
} from "@/lib/demo-sim";
import { useDemoSim } from "./use-demo-sim";

const WITHDRAW_FEE_SOL = Number(process.env.NEXT_PUBLIC_WITHDRAW_FEE_SOL ?? 0);
const PCT_PRESETS = [25, 50, 75, 100] as const;

type Phase =
  | { step: "idle" }
  | { step: "building" }
  | { step: "signing" }
  | { step: "confirming" }
  | { step: "done"; txId: string; tokenOut: string; solOut: string };

interface DemoLiquidityManagerProps {
  /** Pre-selected mint (e.g. just created on the Create pool tab). */
  initialMint?: string;
}

/**
 * Simulated Withdraw UI for /admin/demo/liquidity.
 * Visually mirrors LiquidityManager while driving Pooled SOL, Pooled Tokens,
 * and withdrawal outputs from the live admin-configurable AMM simulator.
 */
export function DemoLiquidityManager({
  initialMint,
}: DemoLiquidityManagerProps) {
  const { publicKey, connected } = useWallet();
  const { setVisible: openWalletModal } = useConnectWallet();
  const { network } = useNetwork();
  const searchParams = useSearchParams();

  const launches = usePickerTokens();
  const { config, liveSol, liveTokens, direction } = useDemoSim();

  const [mintInput, setMintInput] = useState(
    initialMint ?? searchParams.get("mint") ?? ""
  );
  const [lookup, setLookup] = useState<"idle" | "loading" | "ready">("idle");
  const [pct, setPct] = useState(100);
  const [phase, setPhase] = useState<Phase>({ step: "idle" });

  // Sync if a mint was just created in the Create Pool tab
  useEffect(() => {
    if (initialMint && !mintInput) {
      Promise.resolve().then(() => setMintInput(initialMint));
    }
  }, [initialMint, mintInput]);

  const mintValid = useMemo(() => {
    try {
      new PublicKey(mintInput.trim());
      return true;
    } catch {
      return false;
    }
  }, [mintInput]);

  const selectedLaunch = launches.find((l) => l.mint === mintInput.trim());

  // Brief realistic pool lookup whenever a valid mint is picked while connected
  useEffect(() => {
    if (!mintValid || !publicKey) {
      const resetId = setTimeout(() => {
        setLookup("idle");
        setPhase({ step: "idle" });
      }, 0);
      return () => clearTimeout(resetId);
    }

    const startId = setTimeout(() => {
      setPhase({ step: "idle" });
      setLookup("loading");
    }, 0);
    const doneId = setTimeout(() => {
      setLookup("ready");
    }, 320);
    return () => {
      clearTimeout(startId);
      clearTimeout(doneId);
    };
  }, [mintInput, mintValid, publicKey]);

  const hasStake = Boolean(connected && mintValid && lookup === "ready");

  const shareFactor = config.sharePct / 100;
  const userPooledTokens = liveTokens * shareFactor;
  const userPooledSol = liveSol * shareFactor;

  const withdrawFactor = pct / 100;
  const tokenOut = userPooledTokens * withdrawFactor;
  const solOut = userPooledSol * withdrawFactor;

  const busy =
    phase.step === "building" ||
    phase.step === "signing" ||
    phase.step === "confirming";

  const withdraw = useCallback(async () => {
    if (!publicKey || !hasStake) return;
    const capturedTokenOut = formatSimTokens(tokenOut);
    const capturedSolOut = formatSimSol(solOut);

    setPhase({ step: "building" });
    await new Promise((r) => setTimeout(r, 450));
    setPhase({ step: "signing" });
    await new Promise((r) => setTimeout(r, 700));
    setPhase({ step: "confirming" });
    await new Promise((r) => setTimeout(r, 900));

    setPhase({
      step: "done",
      txId: fakeSolanaSignature(),
      tokenOut: capturedTokenOut,
      solOut: capturedSolOut,
    });
  }, [publicKey, hasStake, tokenOut, solOut]);

  const solColorCls =
    direction === "up"
      ? "text-accent"
      : direction === "down"
        ? "text-red-400"
        : "text-zinc-100";

  const tokenColorCls =
    direction === "down"
      ? "text-accent"
      : direction === "up"
        ? "text-red-400"
        : "text-zinc-100";

  if (phase.step === "done") {
    return (
      <div className="surface-card p-6 text-center sm:p-8">
        <div className="mx-auto grid size-14 place-items-center rounded-xl border border-accent/30 bg-accent/15 text-xl font-bold text-accent">
          ✓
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
          <button
            type="button"
            onClick={() => setPhase({ step: "idle" })}
            className="btn-subtle px-5 py-2 text-sm"
          >
            Back to pool
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="surface-card p-5 sm:p-6">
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
                  className={`flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-xs transition-colors sm:text-sm ${
                    mintInput.trim() === l.mint
                      ? "border-accent/50 bg-accent/10 text-zinc-100"
                      : "border-white/[0.08] bg-[#181c23] text-zinc-400 hover:text-zinc-200"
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
        </div>

        {hasStake && (
          <>
            {/* Position summary */}
            <dl className="grid gap-1.5 rounded-xl border border-white/[0.07] bg-[#0e1116] p-4 text-sm">
              <div className="flex justify-between">
                <dt className="text-zinc-500">Your share of the pool</dt>
                <dd className="font-mono font-medium tabular-nums">
                  {config.sharePct.toFixed(2)}%
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-zinc-500">
                  Pooled {selectedLaunch ? `$${selectedLaunch.symbol}` : "tokens"}
                </dt>
                <dd
                  className={`font-mono font-medium tabular-nums transition-colors duration-300 ${tokenColorCls}`}
                >
                  {formatSimTokens(userPooledTokens)}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-zinc-500">Pooled SOL</dt>
                <dd
                  className={`font-mono font-medium tabular-nums transition-colors duration-300 ${solColorCls}`}
                >
                  {formatSimSol(userPooledSol)}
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
            <dl className="grid gap-1.5 rounded-xl border border-white/[0.07] bg-[#0e1116] p-4 text-sm">
              <div className="flex justify-between">
                <dt className="text-zinc-500">
                  You receive{" "}
                  {selectedLaunch ? `$${selectedLaunch.symbol}` : "tokens"}
                </dt>
                <dd
                  className={`font-mono font-medium tabular-nums transition-colors duration-300 ${tokenColorCls}`}
                >
                  ~{formatSimTokens(tokenOut)}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-zinc-500">You receive SOL</dt>
                <dd
                  className={`font-mono font-medium tabular-nums transition-colors duration-300 ${solColorCls}`}
                >
                  ~{formatSimSol(solOut)}
                </dd>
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

        {connected ? (
          <button
            type="button"
            disabled={!hasStake || busy}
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
