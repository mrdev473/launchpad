import Link from "next/link";
import type { Launch } from "@/lib/launches";
import { timeAgo } from "@/lib/time-ago";

/**
 * The compact launch ticker: one row per coin, linking to its share page.
 * Shared by the explore-page feed and the /launches directory.
 */
export function LaunchList({ launches }: { launches: Launch[] }) {
  return (
    <ul className="divide-y divide-white/[0.06] rounded-xl border border-white/[0.07] bg-[#12151b]">
      {launches.map((l) => (
        <li key={l.mint}>
          <Link
            href={`/coin/${l.mint}`}
            className="flex items-center gap-3 px-4 py-2.5 text-sm transition-colors hover:bg-[#181c23]"
          >
            <span className="w-12 shrink-0 font-mono text-xs text-zinc-500">
              [{timeAgo(l.createdAt)}]
            </span>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={l.image}
              alt=""
              className="size-6 rounded-md bg-[#1a1e26] object-cover"
            />
            <span className="shrink-0 font-mono font-bold text-pos">
              ${l.symbol}
            </span>
            <span className="min-w-0 flex-1 truncate text-zinc-400">
              {l.name}
            </span>
            {l.network === "devnet" && (
              <span className="shrink-0 rounded border border-white/10 px-1.5 py-0.5 text-[10px] uppercase text-zinc-600">
                devnet
              </span>
            )}
            <span className="shrink-0 text-xs text-zinc-600">view →</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
