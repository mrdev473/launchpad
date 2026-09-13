"use client";

import { useEffect, useMemo, useState } from "react";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { useWalletModal } from "@solana/wallet-adapter-react-ui";
import {
  CURVE_LAUNCH_RENT_SOL,
  launchOnCurve,
  type CurveLaunchPhase,
  type CurveLaunchResult,
} from "@/lib/create/curve-launch";
import { quoteBuy, rawAmount, uiAmount, type CurvePoolState } from "@/lib/curve/math";
import {
  CURVE_GRADUATION_SOL,
  CURVE_QUOTE_DECIMALS,
  CURVE_SUPPLY,
  CURVE_TOKEN_DECIMALS,
  CURVE_TOTAL_FUND_RAISING,
  CURVE_TOTAL_SELL,
  DEFAULT_SLIPPAGE_BPS,
} from "@/lib/curve/params";
import { RAYDIUM_PROTOCOL_FEE_BPS } from "@/lib/launchlab/config";
import type { FormState } from "@/lib/create-draft";
import { useNetwork } from "../solana-providers";

/** Our live fee config, mirrored for the UI (on-chain values are the truth). */
const PLATFORM_FEE_BPS = Number(process.env.NEXT_PUBLIC_LAUNCHLAB_PLATFORM_FEE_BPS ?? 50);
const CREATOR_FEE_BPS = Number(process.env.NEXT_PUBLIC_LAUNCHLAB_CREATOR_FEE_BPS ?? 25);
const TOTAL_FEE_BPS = RAYDIUM_PROTOCOL_FEE_BPS + PLATFORM_FEE_BPS + CREATOR_FEE_BPS;

const QUICK_BUYS = [0, 0.1, 0.5, 1];

const PHASE_LABEL: Record<CurveLaunchPhase, string> = {
  uploading: "> uploading logo & metadata…",
  preparing: "> preparing your launch…",
  signing: "> approve the payment in your wallet…",
  confirming: "> confirming payment…",
  creating: "> creating your coin on-chain (≈30 s)…",
  registering: "> listing your coin…",
};

export function CurveLaunchStep({
  form,
  logoFile,
  onBack,
  onDone,
}: {
  form: FormState;
  logoFile: File | null;
  onBack: () => void;
  onDone: (result: CurveLaunchResult) => void;
}) {
  const { connection } = useConnection();
  const wallet = useWallet();
  const { setVisible: openWalletModal } = useWalletModal();
  const { network } = useNetwork();

  const [firstBuy, setFirstBuy] = useState("0");
  const [phase, setPhase] = useState<CurveLaunchPhase | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [initState, setInitState] = useState<CurvePoolState | null>(null);
  // Terms acceptance, remembered per browser.
  const [agreed, setAgreed] = useState(false);
  useEffect(() => {
    try {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- localStorage is client-only
      setAgreed(localStorage.getItem("coinblast:terms-accepted") === "1");
    } catch {
      /* ignore */
    }
  }, []);
  const toggleAgree = (v: boolean) => {
    setAgreed(v);
    try {
      if (v) localStorage.setItem("coinblast:terms-accepted", "1");
      else localStorage.removeItem("coinblast:terms-accepted");
    } catch {
      /* ignore */
    }
  };

  // Starting reserves of a fresh pool (Raydium's published defaults) for the
  // first-buy preview; loaded lazily because it comes from the SDK bundle.
  useEffect(() => {
    let cancelled = false;
    import("@raydium-io/raydium-sdk-v2").then(({ LaunchpadPoolInitParam }) => {
      if (cancelled) return;
      setInitState({
        virtualA: BigInt(LaunchpadPoolInitParam.virtualA.toString()),
        virtualB: BigInt(LaunchpadPoolInitParam.virtualB.toString()),
        realA: 0n,
        realB: 0n,
        totalSellA: CURVE_TOTAL_SELL,
        totalFundRaisingB: CURVE_TOTAL_FUND_RAISING,
        supply: CURVE_SUPPLY,
        decimalsA: CURVE_TOKEN_DECIMALS,
        decimalsB: CURVE_QUOTE_DECIMALS,
        status: 0,
      });
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const firstBuySol = Number(firstBuy) || 0;
  const preview = useMemo(() => {
    if (!initState || firstBuySol <= 0) return null;
    try {
      const q = quoteBuy(
        initState,
        rawAmount(firstBuySol, CURVE_QUOTE_DECIMALS),
        {
          protocolFeeRate: BigInt(RAYDIUM_PROTOCOL_FEE_BPS * 100),
          platformFeeRate: BigInt(PLATFORM_FEE_BPS * 100),
          creatorFeeRate: BigInt(CREATOR_FEE_BPS * 100),
          shareFeeRate: 0n,
        },
        DEFAULT_SLIPPAGE_BPS
      );
      const tokens = uiAmount(q.amountOut, CURVE_TOKEN_DECIMALS);
      return {
        tokens,
        pctOfSupply: (tokens / uiAmount(CURVE_SUPPLY, CURVE_TOKEN_DECIMALS)) * 100,
        feeSol: uiAmount(q.fees.total, CURVE_QUOTE_DECIMALS),
      };
    } catch {
      return null;
    }
  }, [initState, firstBuySol]);

  const busy = phase !== null;
  const symbol = form.symbol.trim().toUpperCase() || "COIN";
  const totalSol = CURVE_LAUNCH_RENT_SOL + firstBuySol;

  const launch = async () => {
    if (!wallet.publicKey || !logoFile) return;
    setError(null);
    try {
      const result = await launchOnCurve({
        connection,
        wallet: {
          publicKey: wallet.publicKey,
          signTransaction: wallet.signTransaction,
          sendTransaction: wallet.sendTransaction,
        },
        network,
        input: {
          name: form.name,
          symbol: form.symbol,
          description: form.description,
          website: form.website,
          twitter: form.twitter,
          telegram: form.telegram,
          logoFile,
          firstBuySol,
        },
        onPhase: (p) => setPhase(p),
      });
      setPhase(null);
      onDone(result);
    } catch (e) {
      setPhase(null);
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <div className="grid gap-4">
      <div className="rounded-lg border border-accent/20 bg-accent/[0.05] px-4 py-3 text-sm leading-relaxed text-zinc-300">
        <p className="font-semibold text-zinc-100">Bonding-curve launch</p>
        <p className="mt-1 text-xs text-zinc-400">
          1,000,000,000 ${symbol} are created and 79.3% go on sale on a curve:
          the price rises with every buy. Trading starts on CoinBlast the
          moment you launch. At {CURVE_GRADUATION_SOL} SOL raised the coin
          graduates to a Raydium pool automatically. Mint and freeze
          authorities are held by the program — nobody can print more or
          freeze holders.
        </p>
      </div>

      <div className="grid gap-1.5">
        <span className="flex items-baseline justify-between text-sm font-medium text-zinc-300">
          Your first buy
          <span className="text-xs text-zinc-600">optional — be the first holder</span>
        </span>
        <div className="flex gap-2">
          <div className="relative flex-1">
            <input
              className="field-input pr-12"
              inputMode="decimal"
              placeholder="0"
              value={firstBuy}
              disabled={busy}
              onChange={(e) => setFirstBuy(e.target.value.replace(/[^0-9.]/g, ""))}
            />
            <span className="pointer-events-none absolute inset-y-0 right-3 grid place-items-center font-mono text-xs text-zinc-500">
              SOL
            </span>
          </div>
          {QUICK_BUYS.map((v) => (
            <button
              key={v}
              type="button"
              disabled={busy}
              onClick={() => setFirstBuy(String(v))}
              className={`btn-secondary h-11 px-3 text-xs ${firstBuySol === v ? "border-accent/50 text-accent" : ""}`}
            >
              {v}
            </button>
          ))}
        </div>
        {preview && (
          <p className="text-xs text-zinc-500">
            ≈ {Math.floor(preview.tokens).toLocaleString("en-US")} ${symbol} (
            {preview.pctOfSupply.toFixed(2)}% of supply)
          </p>
        )}
      </div>

      <dl className="grid gap-1.5 rounded-lg border border-white/10 bg-white/[0.02] p-4 text-sm">
        <div className="flex justify-between">
          <dt className="text-zinc-500">Solana network rent &amp; fees</dt>
          <dd className="font-mono font-medium">{CURVE_LAUNCH_RENT_SOL} SOL</dd>
        </div>
        <div className="flex justify-between">
          <dt className="text-zinc-500">CoinBlast launch fee</dt>
          <dd className="font-mono font-medium text-pos">free</dd>
        </div>
        <div className="flex justify-between">
          <dt className="text-zinc-500">First buy</dt>
          <dd className="font-mono font-medium">{firstBuySol > 0 ? `${firstBuySol} SOL` : "—"}</dd>
        </div>
        <div className="flex justify-between">
          <dt className="text-zinc-500">
            Trading fee on every buy &amp; sell
          </dt>
          <dd className="font-mono font-medium">{(TOTAL_FEE_BPS / 100).toFixed(2)}%</dd>
        </div>
        <p className="text-[11px] leading-relaxed text-zinc-600">
          {(RAYDIUM_PROTOCOL_FEE_BPS / 100).toFixed(2)}% Raydium ·{" "}
          {(PLATFORM_FEE_BPS / 100).toFixed(2)}% CoinBlast ·{" "}
          <span className="text-pos">{(CREATOR_FEE_BPS / 100).toFixed(2)}% to you, the creator</span>
          {preview ? ` — ${preview.feeSol.toFixed(4)} SOL on your first buy` : ""}
        </p>
        <div className="mt-1 flex justify-between border-t border-white/10 pt-2">
          <dt className="text-zinc-400">Total from your wallet</dt>
          <dd className="font-mono font-bold">{totalSol.toFixed(3)} SOL</dd>
        </div>
        <p className="text-[11px] leading-relaxed text-zinc-600">
          You approve one simple payment. CoinBlast then creates the coin and
          your first buy on-chain and sends the tokens to your wallet — usually
          within 30 seconds.
        </p>
      </dl>

      {error && (
        <p className="rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300">
          {error}
        </p>
      )}

      <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-white/10 bg-white/[0.02] px-4 py-3 text-xs leading-relaxed text-zinc-400">
        <input type="checkbox" className="mt-0.5 size-4 accent-[#00e57a]" checked={agreed} onChange={(e) => toggleAgree(e.target.checked)} disabled={busy} />
        <span>
          I agree to the{" "}
          <a href="/terms" target="_blank" rel="noopener noreferrer" className="text-zinc-200 underline-offset-4 hover:underline">terms &amp; risk notice</a>
          . I understand meme coins are extremely risky, most go to zero, transactions can&apos;t be reversed, and that I&apos;m responsible for the laws that apply to me.
        </span>
      </label>

      <div className="flex gap-3">
        <button type="button" onClick={() => !busy && onBack()} className="btn-secondary h-11 px-5 text-sm">
          ← Back
        </button>
        {wallet.connected ? (
          <button
            type="button"
            disabled={busy || !logoFile || !agreed}
            onClick={launch}
            className="btn-primary h-11 flex-1 text-sm"
          >
            {phase ? PHASE_LABEL[phase] : `Launch $${symbol} on the curve`}
          </button>
        ) : (
          <button type="button" onClick={() => openWalletModal(true)} className="btn-primary h-11 flex-1 text-sm">
            Connect wallet
          </button>
        )}
      </div>
      <p className="text-center text-xs text-zinc-600">
        Signed in your own wallet · keys never leave your device
      </p>
    </div>
  );
}
