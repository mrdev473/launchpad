import Link from "next/link";
import type { FeedToken } from "@/lib/feed";
import type { TickerEvent } from "@/lib/ticker";
import { fmtUsd, fmtNum, fmtSol } from "@/lib/format";
import { LaunchRail } from "./launch-rail";
import { LiveTicker } from "./live-ticker";

/** Show the numbers strip only once the numbers say something. */
const MIN_COINS_FOR_STATS = 10;

export function Hero({
  rail,
  ticker,
  totals,
}: {
  rail: { live: FeedToken[]; graduated: FeedToken[] };
  ticker: TickerEvent[];
  totals: { coins: number; graduated: number; volume24hUsd: number; creatorEarningsSol: number };
}) {
  const showStats = totals.coins >= MIN_COINS_FOR_STATS || totals.graduated > 0;
  return (
    <section className="card relative overflow-hidden p-5 sm:px-7 sm:py-6">
      <div className="flex flex-wrap items-center justify-between gap-x-8 gap-y-4">
        <div className="max-w-2xl">
          <h1 className="text-2xl font-extrabold leading-tight tracking-tight sm:text-[2rem]">
            Launch a meme coin in a minute. <span className="text-accent">Free.</span>
          </h1>
          <p className="mt-1.5 text-sm leading-relaxed text-zinc-400">
            It trades the second it&apos;s live. At 85 SOL the liquidity locks into a Raydium pool for good. You earn 0.25% of every trade.
          </p>
        </div>
        <div className="flex flex-wrap gap-2.5">
          <Link href="/create" className="btn-primary h-10 px-6 text-sm">Launch a coin →</Link>
          <Link href="/about" className="btn-secondary h-10 px-4 text-sm">How it works</Link>
        </div>
      </div>

      <div className="mt-5 border-t border-white/[0.07] pt-4">
        <div className="mb-1.5 flex items-center justify-between font-mono text-[10px] uppercase tracking-[0.15em] text-zinc-500">
          <span>On the curve · {rail.live.length} {rail.live.length === 1 ? "coin" : "coins"} racing to 85 SOL</span>
          <span className="hidden sm:inline">hover a coin</span>
        </div>
        <LaunchRail live={rail.live} graduated={rail.graduated} />
      </div>

      {ticker.length > 0 && (
        <div className="mt-3">
          <LiveTicker initial={ticker} />
        </div>
      )}

      {showStats && (
        <dl className="mt-4 grid grid-cols-2 gap-3 border-t border-white/[0.07] pt-4 sm:grid-cols-4">
          <Stat label="Coins launched" value={fmtNum(totals.coins, false)} />
          <Stat label="24h volume" value={fmtUsd(totals.volume24hUsd, { compact: true })} />
          <Stat label="Earned by creators" value={fmtSol(totals.creatorEarningsSol, 3)} />
          <Stat label="Graduated to Raydium" value={fmtNum(totals.graduated, false)} />
        </dl>
      )}
    </section>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="font-mono text-[10px] uppercase tracking-[0.15em] text-zinc-500">{label}</dt>
      <dd className="mt-1 font-mono text-base font-bold text-zinc-100">{value}</dd>
    </div>
  );
}
