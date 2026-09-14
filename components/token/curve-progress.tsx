"use client";

import { fmtUsd } from "@/lib/format";
import type { TokenState } from "@/lib/token-data";
import { useCoinLive } from "./coin-live";

const fmtQ = (v: number) => v.toLocaleString("en-US", { maximumFractionDigits: v < 100 ? 2 : 0 });

/** "On the curve" card: raised / target and graduation cap, fed by the page's live stream. */
export function CurveProgress({ initial, quoteSymbol }: { initial: TokenState; quoteSymbol: string }) {
  const live = useCoinLive();
  const state = live?.state ?? initial;
  if (state.status === 2) {
    return (
      <div className="flex items-center gap-2">
        <span className="chip !border-accent/40 !bg-accent/10 !text-accent">Graduated</span>
        <span className="text-zinc-300">Trading on Raydium</span>
      </div>
    );
  }
  return (
    <>
      <div className="flex items-center justify-between">
        <span className="chip !border-accent/40 !bg-accent/10 !text-accent">On the curve</span>
        <span className="font-mono text-xs text-zinc-400">{(state.progressBps / 100).toFixed(1)}%</span>
      </div>
      <div className="mt-3 h-2 overflow-hidden rounded-full bg-white/[0.06]">
        <div className="h-full rounded-full bg-gradient-to-r from-[#00c065] to-[#45ffab] transition-[width] duration-500" style={{ width: `${Math.max(state.progressBps / 100, 0.5)}%` }} />
      </div>
      <p className="mt-2 text-xs text-zinc-500">
        {fmtQ(state.raisedQuote)} of {fmtQ(state.targetQuote)} {quoteSymbol} raised. At {fmtQ(state.targetQuote)} {quoteSymbol} the liquidity locks into a Raydium pool for good. Graduation market cap ≈ {fmtUsd(state.graduationMarketCapUsd, { compact: true })}.
      </p>
    </>
  );
}
