import Link from "next/link";
import type { FeedToken } from "@/lib/feed";
import { fmtNum, fmtUsd, shortAddr } from "@/lib/format";
import { timeAgo } from "@/lib/time-ago";

export function TokenCard({ t }: { t: FeedToken }) {
  const pct = Math.min(100, (t.progressBps ?? 0) / 100);
  const graduated = t.status === "graduated";
  return (
    <Link
      href={`/coin/${t.mint}`}
      className="group relative flex flex-col rounded-2xl border border-white/[0.08] bg-white/[0.02] p-4 transition-colors hover:border-accent/40 hover:bg-white/[0.04]"
    >
      <div className="flex items-start gap-3">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={t.image} alt="" className="size-12 shrink-0 rounded-full object-cover ring-1 ring-white/10" />
        <div className="min-w-0 flex-1">
          <p className="truncate font-mono text-xs text-pos">${t.symbol}</p>
          <p className="truncate text-sm font-semibold text-zinc-100">{t.name}</p>
          <p className="truncate text-[11px] text-zinc-500">
            {timeAgo(t.createdAt)} · by {shortAddr(t.creator)}
          </p>
        </div>
        <span className={`shrink-0 rounded px-1.5 py-px text-[9px] font-bold uppercase tracking-wider ${graduated ? "bg-white/10 text-zinc-300" : "bg-accent/15 text-accent"}`}>
          {graduated ? "Graduated" : "Live"}
        </span>
      </div>

      <div className="mt-4 flex items-end justify-between gap-3">
        <div>
          <p className="font-mono text-[10px] uppercase tracking-[0.15em] text-zinc-500">Market cap</p>
          <p className="font-mono text-xl font-bold text-zinc-100">{fmtUsd(t.marketCapUsd, { compact: true })}</p>
        </div>
        <div className="text-right text-[11px] text-zinc-500">
          <p>Vol {fmtUsd(t.volume24hUsd, { compact: true })}</p>
          <p>{fmtNum(t.holders ?? 0, false)} holders</p>
        </div>
      </div>

      {!graduated && (
        <div className="mt-3">
          <div className="h-1.5 overflow-hidden rounded-full bg-white/[0.06]">
            <div className="h-full rounded-full bg-gradient-to-r from-[#00c065] to-[#45ffab]" style={{ width: `${Math.max(pct, 1)}%` }} />
          </div>
          <p className="mt-1 text-[10px] text-zinc-600">{pct.toFixed(1)}% to graduation</p>
        </div>
      )}
      {t.description && (
        <p className="mt-3 line-clamp-2 text-xs leading-relaxed text-zinc-500">{t.description}</p>
      )}
    </Link>
  );
}
