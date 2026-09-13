"use client";

import Link from "next/link";
import { useState } from "react";
import type { FeedToken } from "@/lib/feed";
import { fmtPct, fmtUsd } from "@/lib/format";
import { CoinLogo } from "@/components/coin-logo";

const LANES = 2;
const LANE_H = 34;

/**
 * The launch rail, as a slim strip: every live coin sits on a track from
 * launch (0 SOL) to graduation (85 SOL, Raydium). Position = bonding-curve
 * progress, so coins move right as people buy. Graduates sit past the line.
 */
export function LaunchRail({ live, graduated, targetSol = 85 }: { live: FeedToken[]; graduated: FeedToken[]; targetSol?: number }) {
  const [active, setActive] = useState<string | null>(null);
  const items = live.map((t, i) => ({ t, x: Math.min(97, Math.max(2.5, (t.progressBps ?? 0) / 100)), lane: i % LANES }));
  const trackH = 16 + LANES * LANE_H;

  return (
    <div className="relative select-none">
      <div className="relative" style={{ height: trackH }}>
        <div className="absolute inset-x-0 top-1/2 h-px bg-gradient-to-r from-white/5 via-accent/40 to-accent" />
        {[0, 25, 50, 75].map((p) => (
          <div key={p} className={`absolute bottom-0 -translate-x-1/2 ${p === 75 ? "hidden sm:block" : ""}`} style={{ left: `${p}%` }}>
            <p className="whitespace-nowrap font-mono text-[9px] text-zinc-600">{Math.round((p / 100) * targetSol)} SOL</p>
          </div>
        ))}
        {/* Finish line */}
        <div className="absolute inset-y-1 right-0 w-px border-l border-dashed border-accent/60" />
        <div className="absolute bottom-0 right-0 font-mono text-[9px] uppercase tracking-wider text-accent">
          {targetSol} SOL<span className="hidden sm:inline"> · Raydium</span>
        </div>

        {items.length === 0 && (
          <p className="absolute inset-0 grid place-items-center text-xs text-zinc-600">No coins on the curve yet — launch the first one.</p>
        )}

        {items.map(({ t, x, lane }) => {
          const isActive = active === t.mint;
          const top = 4 + lane * LANE_H;
          return (
            <div
              key={t.mint}
              className="absolute"
              style={{ left: `${x}%`, top, transform: "translateX(-50%)", zIndex: isActive ? 30 : 10 }}
              onMouseEnter={() => setActive(t.mint)}
              onMouseLeave={() => setActive(null)}
            >
              {/* Trail */}
              <div className="pointer-events-none absolute right-1/2 top-1/2 h-px -translate-y-1/2 bg-gradient-to-l from-accent/60 to-transparent" style={{ width: `${Math.min(120, 24 + x * 1.2)}px` }} />
              <Link href={`/coin/${t.mint}`} className="rocket relative block" style={{ animationDelay: `${(lane * 0.7 + x * 0.02).toFixed(2)}s` }} aria-label={t.name}>
                <span className="absolute -inset-1 rounded-full bg-accent/25 blur-md" aria-hidden />
                <CoinLogo src={t.image} symbol={t.symbol} mint={t.mint} className="relative size-8" ring="ring-2 ring-accent/60" />
              </Link>
              {isActive && (
                <div className="card absolute left-1/2 top-full z-40 mt-1.5 w-44 -translate-x-1/2 p-2.5 text-xs shadow-xl">
                  <p className="truncate font-semibold text-zinc-100">{t.name} <span className="font-mono text-pos">${t.symbol}</span></p>
                  <p className="mt-1 font-mono text-zinc-300">{fmtUsd(t.marketCapUsd, { compact: true })} <span className="text-zinc-500">mcap</span></p>
                  <p className="font-mono text-zinc-500">{x.toFixed(1)}% to graduation · <span className={(t.priceChange24hPct ?? 0) >= 0 ? "text-pos" : "text-danger"}>{fmtPct(t.priceChange24hPct, 1)}</span></p>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {graduated.length > 0 && (
        <div className="mt-2 flex items-center justify-end gap-2 text-[11px] text-zinc-500">
          <span>Graduated:</span>
          {graduated.map((g) => (
            <Link key={g.mint} href={`/coin/${g.mint}`} className="flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.03] py-0.5 pl-0.5 pr-2 hover:border-accent/40">
              <CoinLogo src={g.image} symbol={g.symbol} mint={g.mint} className="size-5" />
              <span className="font-mono text-zinc-300">${g.symbol}</span>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
