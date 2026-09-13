"use client";

import Link from "next/link";
import type { FeedToken } from "@/lib/feed";
import { fmtPct, fmtUsd, shortAddr } from "@/lib/format";
import { timeAgo } from "@/lib/time-ago";
import { CopyButton } from "@/components/token/copy-button";
import { ProgressRing } from "./progress-ring";
import { Sparkline } from "./sparkline";
import { CoinLogo } from "@/components/coin-logo";

export function TokenCard({ t }: { t: FeedToken }) {
  const pct = Math.min(100, (t.progressBps ?? 0) / 100);
  const graduated = t.status === "graduated";
  const change = t.priceChange24hPct;
  return (
    <div className="card card-hover group relative overflow-hidden p-4">
      {/* Watermark logo */}
      <div className="pointer-events-none absolute -bottom-8 -right-8 opacity-[0.08] blur-[1px] transition-opacity group-hover:opacity-[0.14]" aria-hidden>
        <CoinLogo src={t.image} symbol={t.symbol} mint={t.mint} className="size-36" />
      </div>

      <div className="relative flex items-start justify-between gap-3">
        <Link href={`/coin/${t.mint}`} className="flex items-center gap-3">
          <ProgressRing pct={graduated ? 100 : pct} size={60}>
            <CoinLogo src={t.image} symbol={t.symbol} mint={t.mint} className="size-full" />
          </ProgressRing>
          <div className="min-w-0">
            <p className="font-mono text-xs font-semibold text-pos">${t.symbol}</p>
            <p className="truncate text-sm font-semibold text-zinc-100">{t.name}</p>
            <p className="text-[11px] text-zinc-500">{timeAgo(t.createdAt)} · {shortAddr(t.creator)}</p>
          </div>
        </Link>
        <div className="flex items-center gap-1.5">
          <span className={`chip !px-2 !py-0.5 text-[10px] font-bold uppercase tracking-wider ${graduated ? "" : "chip-active"}`}>
            {graduated ? "Graduated" : pct < 1 ? "New" : `${pct.toFixed(0)}%`}
          </span>
          <CopyButton text={t.mint} label="CA" className="chip !px-2 !py-0.5 !text-[10px] font-bold uppercase tracking-wider" />
        </div>
      </div>

      <Link href={`/coin/${t.mint}`} className="relative mt-4 block">
        <p className="font-mono text-[10px] uppercase tracking-[0.15em] text-zinc-500">Market cap</p>
        <p className="font-mono text-2xl font-bold tracking-tight text-zinc-100">{fmtUsd(t.marketCapUsd, { compact: true })}</p>
        <div className="mt-2 flex items-center gap-2 text-[11px] text-zinc-500">
          <span className="chip !px-2 !py-0.5">
            <span className="inline-block size-2 rounded-full bg-gradient-to-br from-[#9945FF] to-[#14F195]" />
            SOL
          </span>
          <span>{t.holders ?? 0} {t.holders === 1 ? "holder" : "holders"}</span>
        </div>
      </Link>

      <div className="relative mt-4 flex items-end justify-between gap-3 border-t border-white/[0.06] pt-3">
        <div className="text-[11px]">
          <p className="text-zinc-500">Vol {fmtUsd(t.volume24hUsd, { compact: true })}</p>
          <p className={`font-mono font-semibold ${change === null || change === undefined ? "text-zinc-600" : change >= 0 ? "text-pos" : "text-danger"}`}>
            {fmtPct(change, 1)} <span className="font-sans font-normal text-zinc-600">24h</span>
          </p>
        </div>
        <Sparkline points={t.sparkline} width={110} height={30} />
      </div>
    </div>
  );
}
