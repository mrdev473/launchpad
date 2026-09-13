"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { TickerEvent } from "@/lib/ticker";
import { timeAgo } from "@/lib/time-ago";

const LABEL: Record<TickerEvent["kind"], string> = { launch: "launched", buy: "buy", sell: "sell", graduated: "graduated to Raydium" };

/** One-line marquee of the latest launches and trades, polled every 15 s. */
export function LiveTicker({ initial }: { initial: TickerEvent[] }) {
  const [events, setEvents] = useState(initial);
  useEffect(() => {
    const id = setInterval(async () => {
      try {
        const res = await fetch("/api/ticker", { cache: "no-store" });
        if (res.ok) setEvents(((await res.json()) as { events: TickerEvent[] }).events);
      } catch {
        /* keep last */
      }
    }, 15_000);
    return () => clearInterval(id);
  }, []);
  if (events.length === 0) return null;
  const row = [...events, ...events];
  return (
    <div className="relative overflow-hidden border-t border-white/[0.06] pt-3" aria-label="Live activity">
      <div className="pointer-events-none absolute inset-y-0 left-0 z-10 w-12 bg-gradient-to-r from-[#0b0e0c] to-transparent" />
      <div className="pointer-events-none absolute inset-y-0 right-0 z-10 w-12 bg-gradient-to-l from-[#0b0e0c] to-transparent" />
      <div className="ticker flex w-max items-center gap-6 text-[11px] text-zinc-400">
        {row.map((e, i) => (
          <Link key={`${e.mint}-${e.at}-${i}`} href={`/coin/${e.mint}`} className="flex shrink-0 items-center gap-1.5 hover:text-zinc-100">
            <span className={`size-1.5 rounded-full ${e.kind === "buy" || e.kind === "launch" || e.kind === "graduated" ? "bg-pos" : "bg-danger"}`} />
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={e.image} alt="" className="size-4 rounded-full object-cover" />
            <span className="font-mono text-zinc-200">${e.symbol}</span>
            <span>{LABEL[e.kind]}</span>
            {e.amountSol !== undefined && <span className="font-mono text-zinc-300">{e.amountSol.toFixed(3)} SOL</span>}
            <span className="text-zinc-600">{timeAgo(e.at)}</span>
          </Link>
        ))}
      </div>
    </div>
  );
}
