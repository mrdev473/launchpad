"use client";

import Link from "next/link";
import { useState } from "react";
import type { FeedToken } from "@/lib/feed";
import { fmtPct, fmtUsd } from "@/lib/format";

const LANES = 3;

/**
 * The launch rail: every live coin is a rocket on a track from launch (0 SOL)
 * to graduation (85 SOL, Raydium). Position = bonding-curve progress, so
 * coins move right as people buy. Graduates sit past the finish line.
 */
export function LaunchRail({ live, graduated, targetSol = 85 }: { live: FeedToken[]; graduated: FeedToken[]; targetSol?: number }) {
  const [active, setActive] = useState<string | null>(null);
  const items = live.map((t, i) => ({ t, x: Math.min(97, Math.max(3, (t.progressBps ?? 0) / 100)), lane: i % LANES }));

  return (
    <div className="relative select-none">
      {/* Track */}
      <div className="relative h-[168px] sm:h-[188px]">
        <div className="absolute inset-x-0 top-1/2 h-px bg-gradient-to-r from-white/5 via-accent/40 to-accent" />
        {[0, 25, 50, 75].map((p) => (
          <div key={p} className="absolute top-1/2 -translate-y-1/2" style={{ left: `${p}%` }}>
            <div className="h-3 w-px bg-white/15" />
            <p className="mt-1 -translate-x-1/2 whitespace-nowrap font-mono text-[9px] text-zinc-600">{Math.round((p / 100) * targetSol)} SOL</p>
          </div>
        ))}
        {/* Finish line */}
        <div className="absolute inset-y-4 right-0 w-px border-l border-dashed border-accent/60" />
        <div className="absolute right-0 top-0 -translate-y-1 rounded-full border border-accent/40 bg-accent/10 px-2 py-0.5 font-mono text-[9px] uppercase tracking-wider text-accent">
          {targetSol} SOL · graduates to Raydium
        </div>

        {items.length === 0 && (
          <p className="absolute inset-0 grid place-items-center text-sm text-zinc-600">No coins on the curve yet — be the first rocket.</p>
        )}

        {items.map(({ t, x, lane }) => {
          const isActive = active === t.mint;
          const top = 18 + lane * 44; // three lanes
          return (
            <div
              key={t.mint}
              className="absolute"
              style={{ left: `${x}%`, top, transform: "translateX(-50%)", zIndex: isActive ? 30 : 10 }}
              onMouseEnter={() => setActive(t.mint)}
              onMouseLeave={() => setActive(null)}
            >
              {/* Trail */}
              <div className="pointer-events-none absolute right-1/2 top-1/2 h-px w-[60px] -translate-y-1/2 bg-gradient-to-l from-accent/60 to-transparent" style={{ width: `${Math.min(140, 30 + x * 1.3)}px` }} />
              <Link href={`/coin/${t.mint}`} className="rocket relative block" style={{ animationDelay: `${(lane * 0.7 + x * 0.02).toFixed(2)}s` }} aria-label={t.name}>
                <span className="absolute -inset-1 rounded-full bg-accent/25 blur-md" aria-hidden />
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={t.image} alt="" className="relative size-9 rounded-full object-cover ring-2 ring-accent/60 sm:size-10" />
              </Link>
              {isActive && (
                <div className="card absolute left-1/2 top-full z-40 mt-2 w-44 -translate-x-1/2 p-2.5 text-xs shadow-xl">
                  <p className="truncate font-semibold text-zinc-100">{t.name} <span className="font-mono text-pos">${t.symbol}</span></p>
                  <p className="mt-1 font-mono text-zinc-300">{fmtUsd(t.marketCapUsd, { compact: true })} <span className="text-zinc-500">mcap</span></p>
                  <p className="font-mono text-zinc-500">{x.toFixed(1)}% to graduation · <span className={(t.priceChange24hPct ?? 0) >= 0 ? "text-pos" : "text-danger"}>{fmtPct(t.priceChange24hPct, 1)}</span></p>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Graduates */}
      {graduated.length > 0 && (
        <div className="mt-3 flex items-center justify-end gap-2 text-[11px] text-zinc-500">
          <span>Graduated:</span>
          {graduated.map((g) => (
            <Link key={g.mint} href={`/coin/${g.mint}`} className="flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.03] py-0.5 pl-0.5 pr-2 hover:border-accent/40">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={g.image} alt="" className="size-5 rounded-full object-cover" />
              <span className="font-mono text-zinc-300">${g.symbol}</span>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
