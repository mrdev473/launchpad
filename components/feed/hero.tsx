import Link from "next/link";
import type { FeedToken } from "@/lib/feed";
import { fmtPct, fmtUsd, fmtNum, fmtSol } from "@/lib/format";
import { Sparkline } from "./sparkline";

export function Hero({
  featured,
  totals,
}: {
  featured: FeedToken | null;
  totals: { coins: number; graduated: number; volume24hUsd: number; creatorEarningsSol: number };
}) {
  return (
    <section className="card relative overflow-hidden p-6 sm:p-10">
      {/* Decorative curve */}
      <svg viewBox="0 0 800 260" preserveAspectRatio="none" className="pointer-events-none absolute inset-y-0 right-0 hidden h-full w-[62%] lg:block" aria-hidden>
        <defs>
          <linearGradient id="heroFill" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor="#00e57a" stopOpacity="0.18" />
            <stop offset="1" stopColor="#00e57a" stopOpacity="0" />
          </linearGradient>
        </defs>
        <path d="M0,220 C120,200 180,120 260,140 S400,240 480,150 S620,40 700,80 S780,60 800,40 L800,260 L0,260 Z" fill="url(#heroFill)" />
        <path d="M0,220 C120,200 180,120 260,140 S400,240 480,150 S620,40 700,80 S780,60 800,40" fill="none" stroke="#45ffab" strokeOpacity="0.55" strokeWidth="2" className="hero-line" />
      </svg>

      <div className="relative grid gap-8 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)] lg:items-center">
        <div>
          <h1 className="text-4xl font-extrabold leading-[1.05] tracking-tight sm:text-5xl lg:text-6xl">
            Launch coins.
            <br />
            <span className="text-accent">Trade them from second one.</span>
          </h1>
          <p className="mt-5 max-w-lg text-base leading-relaxed text-zinc-400">
            Every coin starts on a bonding curve — no liquidity to add, no rug to
            pull. At 85 SOL it graduates to a locked Raydium pool. Creators earn
            0.25% of every trade, forever.
          </p>
          <div className="mt-7 flex flex-wrap gap-3">
            <Link href="/create" className="btn-primary h-11 px-7 text-sm">Launch a coin →</Link>
            <Link href="/create#how" className="btn-secondary h-11 px-5 text-sm">How it works</Link>
          </div>
        </div>

        {featured && (
          <Link href={`/coin/${featured.mint}`} className="card card-hover relative ml-auto w-full max-w-sm p-5 lg:justify-self-end">
            <p className="font-mono text-[10px] uppercase tracking-[0.15em] text-zinc-500">Trending now</p>
            <div className="mt-3 flex items-center gap-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={featured.image} alt="" className="size-12 rounded-full object-cover ring-2 ring-pos/30" />
              <div className="min-w-0">
                <p className="truncate font-semibold text-zinc-100">
                  {featured.name} <span className="font-mono text-sm text-pos">${featured.symbol}</span>
                </p>
                <p className="text-[11px] text-zinc-500">Paired with SOL · {featured.status === "graduated" ? "graduated" : `${((featured.progressBps ?? 0) / 100).toFixed(1)}% to graduation`}</p>
              </div>
              <span className="ml-auto text-zinc-500">→</span>
            </div>
            <div className="mt-4 flex items-end justify-between gap-3">
              <div>
                <p className="font-mono text-2xl font-bold tracking-tight">{fmtUsd(featured.marketCapUsd, { compact: true })}</p>
                <p className="text-[11px] text-zinc-500">
                  market cap ·{" "}
                  <span className={`font-mono ${(featured.priceChange24hPct ?? 0) >= 0 ? "text-pos" : "text-danger"}`}>{fmtPct(featured.priceChange24hPct, 1)}</span> 24h
                </p>
              </div>
              <Sparkline points={featured.sparkline} width={120} height={36} />
            </div>
          </Link>
        )}
      </div>

      <dl className="relative mt-8 grid grid-cols-2 gap-3 border-t border-white/[0.08] pt-6 sm:grid-cols-4">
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
