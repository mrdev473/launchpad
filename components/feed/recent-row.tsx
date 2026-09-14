import Link from "next/link";
import type { FeedToken } from "@/lib/feed";
import { fmtPct, fmtUsd } from "@/lib/format";
import { CoinLogo } from "@/components/coin-logo";

/** "Recently launched": the newest coins as a scrolling row of compact cards. */
export function RecentRow({ coins }: { coins: FeedToken[] }) {
  if (coins.length === 0) return null;
  return (
    <div className="-mx-4 flex gap-3 overflow-x-auto px-4 pb-1 sm:-mx-6 sm:px-6 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      {coins.map((t) => {
        const change = t.priceChange24hPct;
        return (
          <Link key={t.mint} href={`/coin/${t.mint}`} className="card card-hover flex w-[300px] shrink-0 items-center gap-3 p-2.5">
            <CoinLogo src={t.image} symbol={t.symbol} mint={t.mint} className="size-[88px] !rounded-xl" />
            <div className="min-w-0">
              <p className="truncate text-[15px] font-bold text-zinc-100">${t.symbol}</p>
              <p className="mt-1 flex items-baseline gap-2 font-mono text-sm">
                <span className="font-semibold text-zinc-100">{fmtUsd(t.marketCapUsd, { compact: true })}</span>
                <span className={`text-xs ${change === null || change === undefined ? "text-zinc-600" : change >= 0 ? "text-pos" : "text-danger"}`}>{fmtPct(change ?? 0, 2)}</span>
              </p>
              <p className="mt-1 font-mono text-xs text-zinc-500">
                <span className="text-zinc-300">{fmtUsd(t.volume24hUsd ?? 0, { compact: true })}</span> Vol
              </p>
            </div>
          </Link>
        );
      })}
    </div>
  );
}
