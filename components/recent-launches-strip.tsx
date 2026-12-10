"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import type { Launch } from "@/lib/launches";
import { timeAgo } from "@/lib/time-ago";

/**
 * Compact live social-proof strip shown right under the hero creator card:
 * proves real tokens are launching on CoinBlast right now without cluttering
 * the page. Hides itself cleanly if there are no launches yet.
 */
export function RecentLaunchesStrip() {
  const [launches, setLaunches] = useState<Launch[]>([]);
  const [total, setTotal] = useState(0);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/launches?scope=all&limit=4")
      .then((r) => r.json())
      .then((d) => {
        if (cancelled) return;
        setLaunches(d.launches ?? []);
        setTotal(d.total ?? (d.launches?.length || 0));
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  if (launches.length === 0) return null;

  return (
    <div className="mt-8 rounded-xl border border-white/[0.07] bg-white/[0.02] px-4 py-3 text-left">
      <div className="flex items-center justify-between gap-3">
        <p className="flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.16em] text-zinc-500">
          <span className="relative flex size-2">
            <span className="absolute inline-flex size-2 animate-ping rounded-full bg-accent opacity-75" />
            <span className="relative inline-flex size-2 rounded-full bg-accent" />
          </span>
          {total > 1 ? `${total} coins launched` : "Recently launched"}
        </p>
        <Link
          href="/launches"
          className="text-xs text-zinc-500 transition-colors hover:text-accent"
        >
          View all →
        </Link>
      </div>
      <div className="mt-2.5 flex flex-wrap gap-2">
        {launches.map((l) => (
          <Link
            key={l.mint}
            href={`/coin/${l.mint}`}
            className="flex items-center gap-2 rounded-full border border-white/[0.08] bg-black/30 py-1 pl-1.5 pr-3 text-xs transition-colors hover:border-accent/40 hover:bg-accent/[0.05]"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={l.image}
              alt=""
              className="size-5 rounded-full bg-white/5 object-cover"
            />
            <span className="font-mono font-bold text-accent">${l.symbol}</span>
            <span className="max-w-[90px] truncate text-zinc-400">
              {l.name}
            </span>
            <span className="font-mono text-[10px] text-zinc-600">
              {timeAgo(l.createdAt)}
            </span>
          </Link>
        ))}
      </div>
    </div>
  );
}
