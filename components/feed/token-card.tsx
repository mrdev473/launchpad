import Link from "next/link";
import type { FeedToken } from "@/lib/feed";
import { fmtPct, fmtUsd, shortAddr } from "@/lib/format";
import { timeAgo } from "@/lib/time-ago";
import { CoinLogo } from "@/components/coin-logo";
import { CopyButton } from "@/components/token/copy-button";
import { ChainMark } from "@/components/chain-mark";

/** Image-first coin card: the picture is the pitch, the numbers sit under it. */
export function TokenCard({ t }: { t: FeedToken }) {
  const change = t.priceChange24hPct;
  const graduated = t.status === "graduated";
  const pct = Math.min(100, (t.progressBps ?? 0) / 100);
  return (
    <div className="card card-hover group relative overflow-hidden p-3">
      <Link href={`/coin/${t.mint}`} className="block">
        <div className="relative aspect-square w-full overflow-hidden rounded-xl bg-white/[0.03]">
          <CoinLogo src={t.image} symbol={t.symbol} mint={t.mint} className="size-full !rounded-xl" />
          <span className={`absolute left-2 top-2 rounded-md px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider backdrop-blur ${graduated ? "bg-black/60 text-zinc-200" : "bg-black/60 text-accent"}`}>
            {t.chain === "robinhood" ? "Live on Uniswap" : graduated ? "Graduated" : pct < 1 ? "New" : t.quoteSymbol && t.quoteSymbol !== "SOL" ? `${pct.toFixed(0)}% · ${t.quoteSymbol} pair` : `${pct.toFixed(0)}% to 85 SOL`}
          </span>
          <span className="absolute right-2 top-2 grid size-6 place-items-center rounded-md bg-black/60 backdrop-blur" title={t.chain === "robinhood" ? "Robinhood Chain" : "Solana"}>
            <ChainMark chain={t.chain} className="size-3.5" />
          </span>
        </div>
        <div className="mt-3 flex items-baseline justify-between gap-2">
          <p className="truncate text-[15px] font-bold text-zinc-100">{t.name}</p>
          <p className="shrink-0 font-mono text-sm font-semibold text-zinc-400">{t.symbol}</p>
        </div>
        <div className="mt-1.5 flex items-baseline gap-2">
          <p className="font-mono text-sm font-bold text-zinc-100">{fmtUsd(t.marketCapUsd, { compact: true })}</p>
          <p className="text-[11px] text-zinc-500">MCAP</p>
          <p className={`ml-auto font-mono text-xs font-semibold ${change === null || change === undefined ? "text-zinc-600" : change >= 0 ? "text-pos" : "text-danger"}`}>
            {change === null || change === undefined ? "—" : `${change >= 0 ? "▲" : "▼"} ${fmtPct(Math.abs(change), 1).replace("+", "")}`}
          </p>
        </div>
      </Link>
      <div className="mt-2 flex items-center justify-between text-[11px] text-zinc-500">
        <CopyButton text={t.mint} label={shortAddr(t.mint)} className="!text-[11px] !text-zinc-500" />
        <span>{timeAgo(t.createdAt)}</span>
      </div>
    </div>
  );
}
