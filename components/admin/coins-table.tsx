"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { AdminCoin } from "@/lib/admin-data";
import { fmtNum, fmtUsd, shortAddr } from "@/lib/format";
import { fmtAmount } from "@/lib/admin/format";
import { timeAgo } from "@/lib/time-ago";
import { CoinLogo } from "@/components/coin-logo";

type Key = "createdAt" | "marketCapUsd" | "volume1hUsd" | "volume24hUsd" | "holders" | "progressBps" | "ourFeesEst";

const COLUMNS: { key: Key; label: string }[] = [
  { key: "marketCapUsd", label: "Mcap" },
  { key: "volume1hUsd", label: "Vol 1h" },
  { key: "volume24hUsd", label: "Vol 24h" },
  { key: "holders", label: "Holders" },
  { key: "progressBps", label: "Curve" },
  { key: "ourFeesEst", label: "Our fees ≈" },
  { key: "createdAt", label: "Age" },
];

/** Sortable table of every curve coin with a hide/show switch per row. */
export function CoinsTable({ coins }: { coins: AdminCoin[] }) {
  const [sort, setSort] = useState<Key>("volume24hUsd");
  const [dir, setDir] = useState<1 | -1>(-1);
  const [showHidden, setShowHidden] = useState(false);
  const [pending, startTransition] = useTransition();
  const [busy, setBusy] = useState<string | null>(null);
  const router = useRouter();

  const rows = useMemo(() => {
    const list = coins.filter((c) => showHidden || !c.flagged);
    return [...list].sort((a, b) => ((Number(a[sort]) || 0) - (Number(b[sort]) || 0)) * dir);
  }, [coins, sort, dir, showHidden]);

  const toggle = (key: Key) => {
    if (sort === key) setDir((d) => (d === 1 ? -1 : 1));
    else {
      setSort(key);
      setDir(-1);
    }
  };

  const setFlag = async (mint: string, flagged: boolean) => {
    setBusy(mint);
    try {
      const res = await fetch("/api/admin/tokens/flag", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mint, flagged }),
      });
      if (res.ok) startTransition(() => router.refresh());
    } finally {
      setBusy(null);
    }
  };

  const hiddenCount = coins.filter((c) => c.flagged).length;
  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-500">
        <span>{rows.length} coins{hiddenCount ? ` · ${hiddenCount} hidden` : ""}</span>
        <label className="flex cursor-pointer items-center gap-2">
          <input type="checkbox" className="accent-[#00e57a]" checked={showHidden} onChange={(e) => setShowHidden(e.target.checked)} />
          show hidden
        </label>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[820px] text-xs">
          <thead className="text-left font-mono text-[10px] uppercase tracking-[0.15em] text-zinc-500">
            <tr>
              <th className="py-2 pr-2 font-medium">Coin</th>
              <th className="py-2 pr-2 font-medium">Status</th>
              {COLUMNS.map((c) => (
                <th key={c.key} className="py-2 pr-2 text-right font-medium">
                  <button type="button" onClick={() => toggle(c.key)} className={`hover:text-zinc-200 ${sort === c.key ? "text-accent" : ""}`}>
                    {c.label}
                    {sort === c.key ? (dir === -1 ? " ↓" : " ↑") : ""}
                  </button>
                </th>
              ))}
              <th className="py-2 pr-2 font-medium">Creator</th>
              <th className="py-2 text-right font-medium" />
            </tr>
          </thead>
          <tbody className="divide-y divide-white/5">
            {rows.map((c) => {
              const pct = Math.min(100, (c.progressBps ?? 0) / 100);
              return (
                <tr key={c.mint} className={c.flagged ? "opacity-50" : ""}>
                  <td className="py-2 pr-2">
                    <a href={`/coin/${c.mint}`} className="flex items-center gap-2 hover:text-accent" target="_blank" rel="noopener noreferrer">
                      <CoinLogo src={c.image} symbol={c.symbol} mint={c.mint} className="size-6" />
                      <span className="min-w-0">
                        <span className="block truncate font-semibold text-zinc-200">{c.name}</span>
                        <span className="block font-mono text-[10px] text-zinc-500">${c.symbol} · {shortAddr(c.mint)}{c.quoteSymbol !== "SOL" ? ` · ${c.quoteSymbol} pair` : ""}</span>
                      </span>
                    </a>
                  </td>
                  <td className="py-2 pr-2">
                    <span className={`rounded px-1.5 py-px font-mono text-[10px] uppercase ${c.status === "graduated" ? "bg-white/10 text-zinc-200" : c.status === "live" ? "bg-accent/15 text-accent" : "bg-white/5 text-zinc-500"}`}>
                      {c.status}
                    </span>
                  </td>
                  <td className="py-2 pr-2 text-right font-mono tabular-nums text-zinc-200">{fmtUsd(c.marketCapUsd, { compact: true })}</td>
                  <td className="py-2 pr-2 text-right font-mono tabular-nums text-zinc-300">{fmtUsd(c.volume1hUsd ?? 0, { compact: true })}</td>
                  <td className="py-2 pr-2 text-right font-mono tabular-nums text-zinc-300">
                    {fmtUsd(c.volume24hUsd ?? 0, { compact: true })} <span className="text-zinc-600">· {fmtNum(c.trades24h ?? 0, false)} tx</span>
                  </td>
                  <td className="py-2 pr-2 text-right font-mono tabular-nums text-zinc-300">{c.holders ?? 0}</td>
                  <td className="py-2 pr-2 text-right font-mono tabular-nums text-zinc-300">{c.status === "graduated" ? "100%" : `${pct < 1 && pct > 0 ? "<1" : pct.toFixed(0)}%`}</td>
                  <td className="py-2 pr-2 text-right font-mono tabular-nums text-zinc-300" title={`creator paid ${fmtAmount(c.creatorPaid, c.quoteSymbol)}`}>
                    {c.ourFeesEst > 0 ? fmtAmount(c.ourFeesEst, c.quoteSymbol) : "—"}
                  </td>
                  <td className="py-2 pr-2 text-right font-mono tabular-nums text-zinc-500">{timeAgo(c.createdAt)}</td>
                  <td className="py-2 pr-2 font-mono text-zinc-500">{shortAddr(c.creator)}</td>
                  <td className="py-2 text-right">
                    <button
                      type="button"
                      disabled={busy === c.mint || pending}
                      onClick={() => setFlag(c.mint, !c.flagged)}
                      className="chip !px-2 !py-0.5 text-[10px] disabled:opacity-50"
                    >
                      {c.flagged ? "Show" : "Hide"}
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
