"use client";

import { useState } from "react";
import type { Report, ReportStatus } from "@/lib/reports";
import { timeAgo } from "@/lib/time-ago";

type Filter = "all" | "open" | "resolved";

export function ReportList({ initial }: { initial: Report[] }) {
  const [reports, setReports] = useState(initial);
  const [filter, setFilter] = useState<Filter>("open");

  const visible = reports.filter((r) => filter === "all" || r.status === filter);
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
      <div className="mb-3 flex gap-1">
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
      </div>

      {visible.length === 0 ? (
        <p className="py-8 text-center text-sm text-zinc-600">
          {filter === "open" ? "No open reports — all clear. 🎉" : "Nothing here."}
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
