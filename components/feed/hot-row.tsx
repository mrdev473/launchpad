import Link from "next/link";
import type { FeedToken } from "@/lib/feed";
import { fmtPct, fmtUsd } from "@/lib/format";
import { CoinLogo } from "@/components/coin-logo";
import { Sparkline } from "./sparkline";

/** "Hot right now": the most traded coins of the last hour as a row of small cards. */
export function HotRow({ coins }: { coins: FeedToken[] }) {
  if (coins.length === 0) {
    return (
      <p className="rounded-xl border border-dashed border-white/10 px-4 py-5 text-center text-sm text-zinc-600">
        Nothing trading yet — launch the first coin and it shows up here.
      </p>
    );
  }
  return (
    <div className="-mx-5 -mt-2 flex gap-2.5 overflow-x-auto px-5 pb-1 pt-2 sm:-mx-7 sm:px-7 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      {coins.map((t, i) => {
        const change = t.priceChange24hPct;
        const graduated = t.status === "graduated";
        const pct = Math.min(100, (t.progressBps ?? 0) / 100);
        return (
          <Link
            key={t.mint}
            href={`/coin/${t.mint}`}
            className="card card-hover group relative flex w-[212px] shrink-0 flex-col gap-2.5 p-3 sm:w-[224px]"
          >
            {i === 0 && (
              <span className="absolute -top-2 left-3 rounded-md border border-accent/40 bg-[#0b1a11] px-1.5 py-px font-mono text-[9px] font-bold uppercase tracking-wider text-accent">
                #1 hot
              </span>
            )}
            <div className="flex items-center gap-2.5">
              <CoinLogo src={t.image} symbol={t.symbol} mint={t.mint} className="size-9" ring="ring-1 ring-white/10" />
              <div className="min-w-0">
                <p className="truncate font-mono text-xs font-semibold text-pos">${t.symbol}</p>
                <p className="truncate text-xs text-zinc-400">{t.name}</p>
              </div>
            </div>
            <div className="flex items-end justify-between gap-2">
              <div>
                <p className="font-mono text-base font-bold leading-none text-zinc-100">{fmtUsd(t.marketCapUsd, { compact: true })}</p>
                <p className={`mt-1 font-mono text-[11px] font-semibold ${change === null || change === undefined ? "text-zinc-600" : change >= 0 ? "text-pos" : "text-danger"}`}>
                  {fmtPct(change, 1)} <span className="font-sans font-normal text-zinc-600">24h</span>
                </p>
              </div>
              <Sparkline points={t.sparkline} width={64} height={22} />
            </div>
            <div className="flex items-center justify-between text-[10px] text-zinc-500">
              <span>{fmtUsd(t.volume1hUsd ?? 0, { compact: true })} <span className="text-zinc-600">last hour</span></span>
              <span className={`font-mono ${graduated ? "text-zinc-300" : "text-accent"}`}>{graduated ? "Graduated" : `${pct < 1 ? "<1" : pct.toFixed(0)}% to 85 SOL`}</span>
            </div>
          </Link>
        );
      })}
    </div>
  );
}
