"use client";

import { useEffect, useState } from "react";
import type { TokenState } from "@/lib/token-data";
import { fmtSol, fmtUsd } from "@/lib/format";

export type LiveState = TokenState & { volume24hSol: number; volume24hUsd: number; trades24h: number };

/** Stat tiles + graduation progress, polled every 8 s. */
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

  const pct = Math.min(100, s.progressBps / 100);
  const graduated = s.status === 2;
  return (
    <div className="grid gap-3">
      <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Tile label="Market cap" value={fmtUsd(s.marketCapUsd, { compact: true })} sub={fmtSol(s.marketCapSol, 2)} />
        <Tile label="Token price" value={fmtUsd(s.priceUsd)} sub={`${s.priceSol.toExponential(3)} SOL`} />
        <Tile label="24h volume" value={fmtUsd(s.volume24hUsd, { compact: true })} sub={`${s.trades24h} trades`} />
        <Tile label={graduated ? "Status" : "Graduates at"} value={graduated ? "Graduated" : fmtUsd(s.graduationMarketCapUsd, { compact: true })} sub={graduated ? "trading on Raydium" : `${s.targetSol} SOL raised`} />
      </dl>
      {!graduated && (
        <div className="rounded-xl border border-white/10 bg-white/[0.02] px-4 py-3">
          <div className="flex items-center justify-between text-xs">
            <span className="text-zinc-400">Bonding curve progress</span>
            <span className="font-mono text-accent">{pct.toFixed(2)}%</span>
          </div>
          <div className="mt-2 h-2 overflow-hidden rounded-full bg-white/[0.06]">
            <div className="h-full rounded-full bg-gradient-to-r from-[#00c065] to-[#45ffab] transition-[width]" style={{ width: `${Math.max(pct, 0.5)}%` }} />
          </div>
          <p className="mt-2 text-[11px] text-zinc-500">
            {fmtSol(s.raisedSol, 3)} of {s.targetSol} SOL raised. At {s.targetSol} SOL the liquidity moves to a Raydium pool automatically and stays locked.
          </p>
        </div>
      )}
    </div>
  );
}

function Tile({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-xl border border-white/10 bg-white/[0.02] px-4 py-3">
      <dt className="font-mono text-[10px] uppercase tracking-[0.15em] text-zinc-500">{label}</dt>
      <dd className="mt-1 truncate font-mono text-lg font-bold text-zinc-100">{value}</dd>
      {sub && <dd className="text-[11px] text-zinc-500">{sub}</dd>}
    </div>
  );
}
