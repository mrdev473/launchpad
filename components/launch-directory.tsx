"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import type { Launch } from "@/lib/launches";
import { LaunchList } from "./launch-list";

const PAGE_SIZE = 100;

/**
 * The full site-wide launch history for the /launches page: every coin ever
 * recorded, newest first, loaded a page at a time. Unlike LaunchFeed this
 * always renders — an empty registry gets a "be the first" invitation.
 */
export function LaunchDirectory() {
  const [launches, setLaunches] = useState<Launch[]>([]);
  const [total, setTotal] = useState<number | null>(null);
  const [loading, setLoading] = useState(false);

  // State is only set from the fetch callbacks, so this is safe to call
  // from the mount effect; the "Loading…" placeholder covers the first page.
  const fetchPage = useCallback((offset: number) => {
    return fetch(`/api/launches?scope=all&limit=${PAGE_SIZE}&offset=${offset}`)
      .then((r) => r.json())
      .then((d) => {
        const page: Launch[] = d.launches ?? [];
        setTotal(d.total ?? page.length);
        setLaunches((prev) => {
          const seen = new Set(prev.map((l) => l.mint));
          return [...prev, ...page.filter((l) => !seen.has(l.mint))];
        });
      })
      .catch(() => {});
  }, []);

  /** "Load more" (event handler): shows the spinner while fetching. */
  const loadPage = useCallback(
    (offset: number) => {
      setLoading(true);
      return fetchPage(offset).finally(() => setLoading(false));
    },
    [fetchPage]
  );

  useEffect(() => {
    fetchPage(0);
  }, [fetchPage]);

  if (total === null) {
    return (
      <div className="mx-auto mt-12 max-w-xl animate-pulse rounded-xl border border-white/10 bg-white/[0.03] p-8 text-center text-sm text-zinc-600">
        Loading launches…
      </div>
    );
  }

  if (total === 0) {
    return (
      <div className="mx-auto mt-12 max-w-xl rounded-xl border border-white/10 bg-white/[0.03] p-10 text-center">
        <p className="text-sm text-zinc-400">
          No coins have been launched yet. Yours could be the first on this
          list.
        </p>
        <Link href="/create#create" className="btn-primary mt-6 h-11 px-7 text-sm">
          Blast your coin
        </Link>
      </div>
    );
  }

  return (
    <section className="mx-auto mt-12 max-w-xl">
      <p className="mb-3 font-mono text-xs uppercase tracking-[0.2em] text-zinc-500">
        {total} {total === 1 ? "coin" : "coins"} and counting
      </p>
      <LaunchList launches={launches} />
      {launches.length < total && (
        <div className="mt-6 text-center">
          <button
            type="button"
            disabled={loading}
            onClick={() => loadPage(launches.length)}
            className="btn-secondary px-5 py-2 text-sm disabled:opacity-50"
          >
            {loading ? "Loading…" : "Load more"}
          </button>
        </div>
      )}
    </section>
  );
}
