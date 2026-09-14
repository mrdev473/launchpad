"use client";

import { useEffect, useState } from "react";
import type { FeedPage, FeedSort, FeedToken } from "@/lib/feed";
import { TokenCard } from "./token-card";
import { ChainMark } from "@/components/chain-mark";

type Tab = "trending" | "new" | "soon" | "graduated";

const TABS: { id: Tab; label: string; sort: FeedSort; status: "live" | "graduated" | null }[] = [
  { id: "trending", label: "Trending", sort: "trending", status: null },
  { id: "new", label: "New", sort: "new", status: null },
  { id: "soon", label: "Soon", sort: "progress", status: "live" },
  { id: "graduated", label: "Graduated", sort: "mcap", status: "graduated" },
];

const SORTS: { id: FeedSort; label: string }[] = [
  { id: "trending", label: "Trending" },
  { id: "mcap", label: "Market cap" },
  { id: "volume", label: "24h volume" },
  { id: "new", label: "Newest" },
  { id: "progress", label: "Closest to graduation" },
];

/** Tabs + sort + cards; first page from the server, then polled every 10 s. */
export function TokenFeed({ initial, initialQuery = "" }: { initial: FeedPage; initialQuery?: string }) {
  const [tab, setTab] = useState<Tab>("trending");
  const [sortOverride, setSortOverride] = useState<FeedSort | null>(null);
  const [q, setQ] = useState(initialQuery);
  const [chainFilter, setChainFilter] = useState<"" | "solana" | "robinhood">("");
  const [page, setPage] = useState<FeedPage>(initial);
  const [loadingMore, setLoadingMore] = useState(false);

  const cfg = TABS.find((t) => t.id === tab)!;
  const sort = sortOverride ?? cfg.sort;

  const params = (cursor?: string | null) => {
    const sp = new URLSearchParams({ sort });
    if (q.trim()) sp.set("q", q.trim());
    if (cfg.status) sp.set("status", cfg.status);
    if (chainFilter) sp.set("chain", chainFilter);
    if (cursor) sp.set("cursor", cursor);
    return sp.toString();
  };

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const res = await fetch(`/api/feed?${params()}`, { cache: "no-store" });
        if (res.ok) {
          const data = (await res.json()) as FeedPage;
          if (!cancelled) setPage((prev) => (prev.tokens.length > data.tokens.length && !q && prev.nextCursor === data.nextCursor ? mergeHead(prev, data) : data));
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
  }, [sort, q, tab, chainFilter]);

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
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-1.5">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                setTab(t.id);
                setSortOverride(null);
              }}
              className={`chip !px-4 !py-2 !text-[13px] font-semibold ${tab === t.id ? "!border-white/20 !bg-white/[0.08] !text-zinc-100" : ""}`}
            >
              {t.label}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-1.5">
          {([["", "All chains"], ["solana", "Solana"], ["robinhood", "Robinhood"]] as const).map(([id, label]) => (
            <button key={id} type="button" onClick={() => setChainFilter(id)} className={`chip !py-2 !text-xs ${chainFilter === id ? "chip-active" : ""}`}>
              {id && <ChainMark chain={id} className="size-3.5" />} {label}
            </button>
          ))}
        </div>
        <div className="ml-auto flex w-full items-center gap-2 sm:w-auto">
          <input
            className="field-input h-10 w-full !py-0 text-sm sm:w-64"
            placeholder="Search all coins"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
          <select
            value={sort}
            onChange={(e) => setSortOverride(e.target.value as FeedSort)}
            className="field-input h-10 w-auto !py-0 pr-8 text-sm"
            aria-label="Sort"
          >
            {SORTS.map((s) => (
              <option key={s.id} value={s.id}>{s.label}</option>
            ))}
          </select>
        </div>
      </div>

      {page.tokens.length === 0 ? (
        <div className="card mt-5 p-12 text-center">
          <p className="text-sm text-zinc-400">{q ? "No coins match that search." : tab === "graduated" ? "No coin has graduated yet." : "No coins yet — launch the first one."}</p>
        </div>
      ) : (
        <div className="mt-5 grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 xl:grid-cols-5">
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

/** Polling returns only the first page; keep already-loaded extra pages. */
function mergeHead(prev: FeedPage, head: FeedPage): FeedPage {
  const headMints = new Set(head.tokens.map((t) => t.mint));
  return { ...prev, total: head.total, tokens: [...head.tokens, ...prev.tokens.filter((t) => !headMints.has(t.mint))] };
}
