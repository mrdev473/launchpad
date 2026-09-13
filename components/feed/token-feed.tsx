"use client";

import { useEffect, useRef, useState } from "react";
import type { FeedPage, FeedSort, FeedToken } from "@/lib/feed";
import { TokenCard } from "./token-card";

const SORTS: { id: FeedSort; label: string }[] = [
  { id: "mcap", label: "Market cap" },
  { id: "new", label: "Newest" },
  { id: "volume", label: "24h volume" },
];

/** Search + sort tabs + cards; first page from the server, then polled. */
export function TokenFeed({ initial, initialSort = "mcap" }: { initial: FeedPage; initialSort?: FeedSort }) {
  const [sort, setSort] = useState<FeedSort>(initialSort);
  const [q, setQ] = useState("");
  const [status, setStatus] = useState<"" | "live" | "graduated">("");
  const [page, setPage] = useState<FeedPage>(initial);
  const [loadingMore, setLoadingMore] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const params = (cursor?: string | null) => {
    const sp = new URLSearchParams({ sort });
    if (q.trim()) sp.set("q", q.trim());
    if (status) sp.set("status", status);
    if (cursor) sp.set("cursor", cursor);
    return sp.toString();
  };

  // Reload on sort / search / status change, then keep polling every 10 s.
  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const res = await fetch(`/api/feed?${params()}`, { cache: "no-store" });
        if (res.ok) {
          const data = (await res.json()) as FeedPage;
          if (!cancelled) setPage((prev) => (prev.tokens.length > data.tokens.length && !q && !cursorChanged(prev, data) ? mergeHead(prev, data) : data));
        }
      } catch {
        /* keep last */
      }
    };
    const t = setTimeout(load, q ? 250 : 0);
    const id = setInterval(load, 10_000);
    return () => {
      cancelled = true;
      clearTimeout(t);
      clearInterval(id);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sort, q, status]);

  // Ctrl/⌘-K focuses search.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        inputRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const loadMore = async () => {
    if (!page.nextCursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const res = await fetch(`/api/feed?${params(page.nextCursor)}`, { cache: "no-store" });
      const data = (await res.json()) as FeedPage;
      setPage((prev) => ({ ...data, tokens: [...prev.tokens, ...data.tokens.filter((t) => !prev.tokens.some((p) => p.mint === t.mint))] }));
    } finally {
      setLoadingMore(false);
    }
  };

  return (
    <section>
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <input
            ref={inputRef}
            className="field-input pr-14"
            placeholder="Search name, ticker or contract address"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
          <kbd className="pointer-events-none absolute inset-y-0 right-3 grid place-items-center font-mono text-[10px] text-zinc-600">⌘K</kbd>
        </div>
        <div className="flex items-center gap-1 rounded-full border border-white/10 bg-white/[0.03] p-1">
          {SORTS.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => setSort(s.id)}
              className={`rounded-full px-3 py-1.5 text-xs font-medium transition-colors ${sort === s.id ? "bg-accent/15 text-accent" : "text-zinc-400 hover:text-zinc-100"}`}
            >
              {s.label}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-1 rounded-full border border-white/10 bg-white/[0.03] p-1">
          {([["", "All"], ["live", "On curve"], ["graduated", "Graduated"]] as const).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setStatus(id)}
              className={`rounded-full px-3 py-1.5 text-xs font-medium transition-colors ${status === id ? "bg-white/10 text-zinc-100" : "text-zinc-400 hover:text-zinc-100"}`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {page.tokens.length === 0 ? (
        <div className="mt-10 rounded-2xl border border-white/10 bg-white/[0.02] p-10 text-center">
          <p className="text-sm text-zinc-400">{q ? "No coins match that search." : "No coins on the curve yet — launch the first one."}</p>
        </div>
      ) : (
        <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {page.tokens.map((t: FeedToken) => (
            <TokenCard key={t.mint} t={t} />
          ))}
        </div>
      )}

      {page.nextCursor && (
        <div className="mt-8 text-center">
          <button type="button" onClick={loadMore} disabled={loadingMore} className="btn-secondary h-11 px-8 text-sm">
            {loadingMore ? "Loading…" : "Load more"}
          </button>
        </div>
      )}
    </section>
  );
}

function cursorChanged(a: FeedPage, b: FeedPage): boolean {
  return a.nextCursor !== b.nextCursor && a.tokens.length <= (b.tokens.length || 0);
}

/** Polling returns only the first page; keep already-loaded extra pages. */
function mergeHead(prev: FeedPage, head: FeedPage): FeedPage {
  const headMints = new Set(head.tokens.map((t) => t.mint));
  return { ...prev, total: head.total, tokens: [...head.tokens, ...prev.tokens.filter((t) => !headMints.has(t.mint))] };
}
