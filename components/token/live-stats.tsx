"use client";

import { useEffect, useState } from "react";
import type { TokenState } from "@/lib/token-data";
import { fmtNum, fmtUsd } from "@/lib/format";

export type LiveState = TokenState & { volume24hSol: number; volume24hUsd: number; trades24h: number };

/** Stat pills, polled every 8 s. */
export function LiveStats({ mint, initial }: { mint: string; initial: LiveState }) {
  const [s, setS] = useState<LiveState>(initial);
  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const res = await fetch(`/api/tokens/${mint}/state`, { cache: "no-store" });
        if (res.ok) {
          const data = (await res.json()) as LiveState;
          if (!cancelled) setS(data);
        }
      } catch {
        /* keep last */
      }
    };
    const id = setInterval(load, 8_000);
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, [mint]);

  const liquidityUsd = s.raisedQuote * s.quoteUsd * 2; // both sides of the curve's real reserves
  return (
    <div className="flex flex-wrap gap-2">
      <Pill label="Market cap" value={fmtUsd(s.marketCapUsd, { compact: true })} />
      <Pill label="Liquidity" value={fmtUsd(liquidityUsd, { compact: true })} />
      <Pill label="24h volume" value={fmtUsd(s.volume24hUsd, { compact: true })} />
      <Pill label="24h trades" value={fmtNum(s.trades24h, false)} />
      <Pill label="Last price" value={fmtUsd(s.priceUsd)} />
    </div>
  );
}

function Pill({ label, value }: { label: string; value: string }) {
  return (
    <div className="card min-w-[120px] px-4 py-2.5">
      <p className="font-mono text-[10px] uppercase tracking-[0.15em] text-zinc-500">{label}</p>
      <p className="mt-0.5 truncate font-mono text-lg font-bold text-zinc-100">{value}</p>
    </div>
  );
}
