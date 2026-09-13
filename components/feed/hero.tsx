import Link from "next/link";
import type { FeedToken } from "@/lib/feed";
import type { TickerEvent } from "@/lib/ticker";
import { fmtUsd, fmtNum, fmtSol } from "@/lib/format";
import { LaunchRail } from "./launch-rail";
import { LiveTicker } from "./live-ticker";

export function Hero({
  rail,
  ticker,
  totals,
}: {
  rail: { live: FeedToken[]; graduated: FeedToken[] };
  ticker: TickerEvent[];
  totals: { coins: number; graduated: number; volume24hUsd: number; creatorEarningsSol: number };
}) {
  return (
    <section className="card relative overflow-hidden p-5 sm:p-8">
      <div className="flex flex-wrap items-end justify-between gap-6">
        <div className="max-w-xl">
          <h1 className="text-3xl font-extrabold leading-[1.05] tracking-tight sm:text-5xl">
            Cook your coin. <span className="whitespace-nowrap text-accent">Blast it off.</span>
          </h1>
          <p className="mt-3 max-w-lg text-sm leading-relaxed text-zinc-400 sm:text-base">
            Every coin starts trading the second it launches and rides the curve
            to 85 SOL, where it graduates to a locked Raydium pool. Creators earn
            0.25% of every trade, forever.
          </p>
        </div>
        <div className="flex flex-wrap gap-3">
          <Link href="/create" className="btn-primary h-11 px-7 text-sm">Launch a coin →</Link>
          <Link href="/about" className="btn-secondary h-11 px-5 text-sm">How it works</Link>
        </div>
      </div>

      <div className="mt-8">
        <div className="mb-2 flex items-center justify-between font-mono text-[10px] uppercase tracking-[0.15em] text-zinc-500">
          <span>Live on the curve · {rail.live.length} coins racing to graduation</span>
          <span className="hidden sm:inline">hover a rocket</span>
        </div>
        <LaunchRail live={rail.live} graduated={rail.graduated} />
      </div>

      <div className="mt-6">
        <LiveTicker initial={ticker} />
      </div>

      <dl className="mt-6 grid grid-cols-2 gap-3 border-t border-white/[0.08] pt-5 sm:grid-cols-4">
        <Stat label="Coins launched" value={fmtNum(totals.coins, false)} />
        <Stat label="24h volume" value={fmtUsd(totals.volume24hUsd, { compact: true })} />
        <Stat label="Earned by creators" value={fmtSol(totals.creatorEarningsSol, 3)} />
        <Stat label="Graduated to Raydium" value={fmtNum(totals.graduated, false)} />
      </dl>
    </section>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="font-mono text-[10px] uppercase tracking-[0.15em] text-zinc-500">{label}</dt>
      <dd className="mt-1 font-mono text-lg font-bold text-zinc-100">{value}</dd>
    </div>
  );
}
