"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import type { AdminCoin } from "@/lib/admin-data";
import { fmtNum, fmtUsd, shortAddr } from "@/lib/format";
import { fmtAmount } from "@/lib/admin/format";
import { timeAgo } from "@/lib/time-ago";
import { CoinLogo } from "@/components/coin-logo";
import { FlagButton } from "@/components/admin/flag-button";
import { Pill } from "@/components/admin/ui";

type Key = "createdAt" | "marketCapUsd" | "volume1hUsd" | "volume24hUsd" | "holders" | "progressBps" | "ourFeesEst";
type Status = "all" | "live" | "graduated" | "hidden";

const COLUMNS: { key: Key; label: string }[] = [
  { key: "marketCapUsd", label: "Mcap" },
  { key: "volume1hUsd", label: "Vol 1h" },
  { key: "volume24hUsd", label: "Vol 24h" },
  { key: "holders", label: "Holders" },
  { key: "progressBps", label: "Curve" },
  { key: "ourFeesEst", label: "Our fees ≈" },
  { key: "createdAt", label: "Age" },
];

const STATUS: { id: Status; label: string }[] = [
  { id: "all", label: "All" },
  { id: "live", label: "On the curve" },
  { id: "graduated", label: "Graduated" },
  { id: "hidden", label: "Hidden" },
];

/** Every curve coin: search, status filter, sortable columns, hide/show per row. */
export function CoinsTable({ coins }: { coins: AdminCoin[] }) {
  const [sort, setSort] = useState<Key>("volume24hUsd");
  const [dir, setDir] = useState<1 | -1>(-1);
  const [status, setStatus] = useState<Status>("all");
  const [q, setQ] = useState("");

  const rows = useMemo(() => {
    const term = q.trim().toLowerCase();
    const list = coins.filter((c) => {
      if (status === "hidden") {
        if (!c.flagged) return false;
      } else {
        if (c.flagged && status !== "all") return false;
        if (status === "live" && c.status !== "live") return false;
        if (status === "graduated" && c.status !== "graduated") return false;
      }
      if (!term) return true;
      return [c.name, c.symbol, c.mint, c.creator, c.quoteSymbol].some((v) => v.toLowerCase().includes(term));
    });
    return [...list].sort((a, b) => ((Number(a[sort]) || 0) - (Number(b[sort]) || 0)) * dir);
  }, [coins, sort, dir, status, q]);

  const toggle = (key: Key) => {
    if (sort === key) setDir((d) => (d === 1 ? -1 : 1));
    else {
      setSort(key);
      setDir(-1);
    }
  };

  const count = (id: Status) =>
    id === "all" ? coins.length : id === "hidden" ? coins.filter((c) => c.flagged).length : coins.filter((c) => !c.flagged && c.status === id).length;

  return (
    <div>
      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap gap-1">
          {STATUS.map((s) => (
            <button key={s.id} type="button" onClick={() => setStatus(s.id)} className={`chip !px-3 !py-1 text-xs ${status === s.id ? "chip-active" : ""}`}>
              {s.label} <span className="text-zinc-600">{count(s.id)}</span>
            </button>
          ))}
        </div>
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search name, symbol, mint or creator"
          className="field-input h-9 w-full !rounded-full !py-0 text-xs sm:w-72"
        />
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[860px] text-xs">
          <thead className="text-left font-mono text-[10px] uppercase tracking-[0.15em] text-zinc-500">
            <tr>
              <th className="py-2 pr-3 font-medium">Coin</th>
              <th className="py-2 pr-3 font-medium">Status</th>
              {COLUMNS.map((c) => (
                <th key={c.key} className="py-2 pr-3 text-right font-medium">
                  <button type="button" onClick={() => toggle(c.key)} className={`hover:text-zinc-200 ${sort === c.key ? "text-accent" : ""}`}>
                    {c.label}
                    {sort === c.key ? (dir === -1 ? " ↓" : " ↑") : ""}
                  </button>
                </th>
              ))}
              <th className="py-2 pr-3 font-medium">Creator</th>
              <th className="py-2 text-right font-medium" />
            </tr>
          </thead>
          <tbody className="divide-y divide-white/5">
            {rows.length === 0 && (
              <tr>
                <td colSpan={COLUMNS.length + 4} className="py-8 text-center text-zinc-600">
                  No coins match.
                </td>
              </tr>
            )}
            {rows.map((c) => {
              const pct = Math.min(100, (c.progressBps ?? 0) / 100);
              return (
                <tr key={c.mint} className={c.flagged ? "opacity-50" : ""}>
                  <td className="py-2.5 pr-3">
                    <Link href={`/admin/coins/${c.mint}`} className="flex items-center gap-2.5 hover:text-accent">
                      <CoinLogo src={c.image} symbol={c.symbol} mint={c.mint} className="size-7" />
                      <span className="min-w-0">
                        <span className="block max-w-[180px] truncate font-semibold text-zinc-200">{c.name}</span>
                        <span className="block font-mono text-[10px] text-zinc-500">
                          ${c.symbol} · {shortAddr(c.mint)}
                          {c.quoteSymbol !== "SOL" ? ` · ${c.quoteSymbol} pair` : ""}
                        </span>
                      </span>
                    </Link>
                  </td>
                  <td className="py-2.5 pr-3">
                    <Pill tone={c.flagged ? "neutral" : c.status === "graduated" ? "neutral" : c.status === "live" ? "good" : "warn"}>{c.flagged ? "hidden" : c.status}</Pill>
                  </td>
                  <td className="py-2.5 pr-3 text-right font-mono tabular-nums text-zinc-200">{fmtUsd(c.marketCapUsd, { compact: true })}</td>
                  <td className="py-2.5 pr-3 text-right font-mono tabular-nums text-zinc-300">{fmtUsd(c.volume1hUsd ?? 0, { compact: true })}</td>
                  <td className="py-2.5 pr-3 text-right font-mono tabular-nums text-zinc-300">
                    {fmtUsd(c.volume24hUsd ?? 0, { compact: true })} <span className="text-zinc-600">· {fmtNum(c.trades24h ?? 0, false)} tx</span>
                  </td>
                  <td className="py-2.5 pr-3 text-right font-mono tabular-nums text-zinc-300">{c.holders ?? 0}</td>
                  <td className="py-2.5 pr-3 text-right font-mono tabular-nums text-zinc-300">{c.status === "graduated" ? "100%" : `${pct < 1 && pct > 0 ? "<1" : pct.toFixed(0)}%`}</td>
                  <td className="py-2.5 pr-3 text-right font-mono tabular-nums text-zinc-300" title={`creator paid ${fmtAmount(c.creatorPaid, c.quoteSymbol)}`}>
                    {c.ourFeesEst > 0 ? fmtAmount(c.ourFeesEst, c.quoteSymbol) : "—"}
                  </td>
                  <td className="py-2.5 pr-3 text-right font-mono tabular-nums text-zinc-500">{timeAgo(c.createdAt)}</td>
                  <td className="py-2.5 pr-3 font-mono text-zinc-500">{shortAddr(c.creator)}</td>
                  <td className="py-2.5 text-right">
                    <FlagButton mint={c.mint} flagged={c.flagged} />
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
