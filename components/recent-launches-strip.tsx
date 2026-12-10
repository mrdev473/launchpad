"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import type { Launch } from "@/lib/launches";
import { timeAgo } from "@/lib/time-ago";

/**
 * Compact live social-proof strip shown right under the hero creator card:
 * proves real tokens are launching on CoinBlast right now without visual noise.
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
    <div className="mt-7 rounded-xl border border-white/[0.07] bg-[#12151b] px-4 py-3 text-left">
      <div className="flex items-center justify-between gap-3">
        <p className="flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.14em] text-zinc-400">
          <span className="size-1.5 rounded-full bg-accent" aria-hidden />
          {total > 1 ? `${total} coins launched` : "Recently launched"}
        </p>
        <Link
          href="/launches"
          className="text-xs text-zinc-500 transition-colors hover:text-zinc-200"
        >
          View all →
        </Link>
      </div>
      <div className="mt-2.5 flex flex-wrap gap-2">
        {launches.map((l) => (
          <Link
            key={l.mint}
            href={`/coin/${l.mint}`}
            className="flex items-center gap-2 rounded-lg border border-white/[0.07] bg-[#181c23] py-1 pl-1.5 pr-2.5 text-xs transition-colors hover:border-white/[0.16]"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={l.image}
              alt=""
              className="size-5 rounded-md bg-[#1f242f] object-cover"
            />
            <span className="font-mono font-semibold text-accent">
              ${l.symbol}
            </span>
            <span className="max-w-[90px] truncate text-zinc-300">
              {l.name}
            </span>
            <span className="font-mono text-[10px] text-zinc-500">
              {timeAgo(l.createdAt)}
            </span>
          </Link>
        ))}
      </div>
    </div>
  );
}
