"use client";

import { useState } from "react";
import type { Report, ReportStatus } from "@/lib/reports";
import { timeAgo } from "@/lib/time-ago";

type Filter = "open" | "resolved" | "all";

export function ReportList({ initial }: { initial: Report[] }) {
  const [reports, setReports] = useState(initial);
  const [filter, setFilter] = useState<Filter>("open");
  const [query, setQuery] = useState("");

  const openCount = reports.filter((r) => r.status === "open").length;
  const resolvedCount = reports.length - openCount;

  const visible = reports.filter((r) => {
    if (filter !== "all" && r.status !== filter) return false;
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return (
      r.message.toLowerCase().includes(q) ||
      (r.email?.toLowerCase().includes(q) ?? false) ||
      (r.wallet?.toLowerCase().includes(q) ?? false)
    );
  });

  async function setStatus(id: string, status: ReportStatus) {
    const prev = reports;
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
    `rounded-md px-2.5 py-1 text-xs font-semibold transition-colors ${
      active
        ? "bg-[#222732] text-zinc-100"
        : "text-zinc-400 hover:text-zinc-200"
    }`;

  return (
    <div>
      <div className="mb-4 flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
        <div className="inline-flex w-fit rounded-lg border border-white/[0.07] bg-[#0e1116] p-0.5">
          <button
            type="button"
            className={tabCls(filter === "open")}
            onClick={() => setFilter("open")}
          >
            Open ({openCount})
          </button>
          <button
            type="button"
            className={tabCls(filter === "resolved")}
            onClick={() => setFilter("resolved")}
          >
            Resolved ({resolvedCount})
          </button>
          <button
            type="button"
            className={tabCls(filter === "all")}
            onClick={() => setFilter("all")}
          >
            All ({reports.length})
          </button>
        </div>

        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search reports…"
          className="w-full rounded-lg border border-white/[0.08] bg-[#1a1e26] px-3 py-1.5 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-accent/60 focus:outline-none sm:w-48"
        />
      </div>

      {visible.length === 0 ? (
        <div className="rounded-lg border border-white/[0.06] bg-[#0e1116] py-10 text-center text-xs text-zinc-500">
          {filter === "open" && !query
            ? "Inbox zero — no open reports."
            : "No matching reports."}
        </div>
      ) : (
        <ul className="max-h-[460px] divide-y divide-white/[0.06] overflow-y-auto pr-1">
          {visible.map((r) => (
            <li
              key={r.id}
              className="flex flex-col gap-3 py-3.5 first:pt-1 sm:flex-row sm:items-start"
            >
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase ${
                      r.category === "bug"
                        ? "bg-red-500/15 text-red-300"
                        : "bg-sky-500/15 text-sky-300"
                    }`}
                  >
                    {r.category}
                  </span>
                  <span className="font-mono text-[11px] text-zinc-500">
                    {timeAgo(r.createdAt)} ago
                  </span>
                  {r.status === "resolved" && (
                    <span className="rounded bg-accent/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase text-accent">
                      resolved
                    </span>
                  )}
                </div>

                <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-zinc-200">
                  {r.message}
                </p>

                {(r.email || r.wallet) && (
                  <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-zinc-400">
                    {r.email && (
                      <a
                        href={`mailto:${r.email}`}
                        className="transition-colors hover:text-accent"
                      >
                        ✉ {r.email}
                      </a>
                    )}
                    {r.wallet && (
                      <a
                        href={`https://solscan.io/account/${r.wallet}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-mono transition-colors hover:text-accent"
                        title={r.wallet}
                      >
                        {r.wallet.slice(0, 4)}…{r.wallet.slice(-4)} ↗
                      </a>
                    )}
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={() =>
                  setStatus(r.id, r.status === "open" ? "resolved" : "open")
                }
                className={
                  r.status === "open"
                    ? "btn-subtle h-8 shrink-0 px-3 text-xs"
                    : "btn-secondary h-8 shrink-0 px-3 text-xs"
                }
              >
                {r.status === "open" ? "Resolve ✓" : "Reopen"}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
