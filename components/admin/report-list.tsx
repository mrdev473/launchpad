"use client";

import { useState } from "react";
import type { Report, ReportCategory, ReportStatus } from "@/lib/reports";
import { timeAgo } from "@/lib/time-ago";

type Filter = "all" | "open" | "resolved";
type Kind = "all" | ReportCategory;

export function ReportList({ initial }: { initial: Report[] }) {
  const [reports, setReports] = useState(initial);
  const [filter, setFilter] = useState<Filter>("open");
  const [kind, setKind] = useState<Kind>("all");
  const [q, setQ] = useState("");

  const term = q.trim().toLowerCase();
  const visible = reports.filter(
    (r) =>
      (filter === "all" || r.status === filter) &&
      (kind === "all" || r.category === kind) &&
      (!term || [r.message, r.email ?? "", r.wallet ?? ""].some((v) => v.toLowerCase().includes(term)))
  );
  const openCount = reports.filter((r) => r.status === "open").length;

  async function setStatus(id: string, status: ReportStatus) {
    const prev = reports;
    // Optimistic flip, reverted if the server disagrees.
    setReports((rs) => rs.map((r) => (r.id === id ? { ...r, status } : r)));
    try {
      const res = await fetch("/api/reports", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, status }),
      });
      if (!res.ok) throw new Error();
    } catch {
      setReports(prev);
    }
  }

  const tabCls = (active: boolean) =>
    `rounded-lg px-3 py-1.5 text-xs transition-colors ${
      active
        ? "bg-accent/10 text-accent"
        : "text-zinc-500 hover:text-zinc-300"
    }`;

  return (
    <div>
      <div className="mb-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-1">
          {(["open", "resolved", "all"] as const).map((f) => (
            <button
              key={f}
              type="button"
              className={tabCls(filter === f)}
              onClick={() => setFilter(f)}
            >
              {f === "open" ? `Open (${openCount})` : f[0].toUpperCase() + f.slice(1)}
            </button>
          ))}
          <span className="mx-1 hidden h-4 w-px bg-white/10 sm:block" />
          {(["all", "bug", "question"] as const).map((k) => (
            <button key={k} type="button" className={`chip !px-3 !py-1 text-xs ${kind === k ? "chip-active" : ""}`} onClick={() => setKind(k)}>
              {k === "all" ? "Bugs + questions" : k === "bug" ? "Bugs" : "Questions"}
            </button>
          ))}
        </div>
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search messages, email or wallet"
          className="field-input h-9 w-full !rounded-full !py-0 text-xs sm:w-64"
        />
      </div>

      {visible.length === 0 ? (
        <p className="py-8 text-center text-sm text-zinc-600">
          {filter === "open" && kind === "all" && !term ? "No open reports — all clear. 🎉" : "Nothing matches."}
        </p>
      ) : (
        <ul className="divide-y divide-white/5">
          {visible.map((r) => (
            <li key={r.id} className="flex flex-col gap-2 py-4 sm:flex-row sm:items-start">
              <div className="flex shrink-0 items-center gap-2 sm:w-32 sm:flex-col sm:items-start">
                <span
                  className={`rounded border px-1.5 py-0.5 text-[10px] uppercase ${
                    r.category === "bug"
                      ? "border-red-500/30 bg-red-500/10 text-red-300"
                      : "border-white/10 bg-white/5 text-zinc-400"
                  }`}
                >
                  {r.category}
                </span>
                <span className="font-mono text-xs text-zinc-600">
                  {timeAgo(r.createdAt)} ago
                </span>
              </div>

              <div className="min-w-0 flex-1">
                <p className="whitespace-pre-wrap text-sm text-zinc-300">
                  {r.message}
                </p>
                {(r.email || r.wallet) && (
                  <p className="mt-1.5 flex flex-wrap gap-3 text-xs text-zinc-500">
                    {r.email && (
                      <a href={`mailto:${r.email}`} className="hover:text-accent">
                        ✉ {r.email}
                      </a>
                    )}
                    {r.wallet && (
                      <span className="font-mono" title={r.wallet}>
                        ◎ {r.wallet.slice(0, 4)}…{r.wallet.slice(-4)}
                      </span>
                    )}
                  </p>
                )}
              </div>

              <button
                type="button"
                onClick={() =>
                  setStatus(r.id, r.status === "open" ? "resolved" : "open")
                }
                className="btn-secondary h-8 shrink-0 px-3 text-xs"
              >
                {r.status === "open" ? "Mark resolved" : "Reopen"}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
