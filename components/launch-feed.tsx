"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import type { Launch } from "@/lib/launches";
import { LaunchList } from "./launch-list";

const POLL_MS = 30_000;

/**
 * Site-wide social proof: the latest coins launched by anyone, polled every
 * 30s so new launches tick in live. Rows link to each coin's share page.
 * Renders nothing until there is at least one launch.
 */
export function LaunchFeed({
  limit = 12,
  viewAllHref,
}: {
  limit?: number;
  viewAllHref?: string;
}) {
  const [launches, setLaunches] = useState<Launch[]>([]);
  const [total, setTotal] = useState(0);

  useEffect(() => {
    let cancelled = false;
    const load = () =>
      fetch(`/api/launches?scope=all&limit=${limit}`)
        .then((r) => r.json())
        .then((d) => {
          if (cancelled) return;
          setLaunches(d.launches ?? []);
          setTotal(d.total ?? (d.launches?.length || 0));
        })
        .catch(() => {});
    load();
    const t = setInterval(load, POLL_MS);
    return () => {
      cancelled = true;
      clearInterval(t);
    };
  }, [limit]);

  if (!launches.length) return null;

  return (
    <section className="mx-auto mt-16 max-w-xl">
      <h2 className="mb-3 flex items-center gap-2.5 font-mono text-xs uppercase tracking-[0.2em] text-zinc-500">
        <span className="relative flex size-2">
          <span className="absolute inline-flex size-2 animate-ping rounded-full bg-accent opacity-75" />
          <span className="relative inline-flex size-2 rounded-full bg-accent" />
        </span>
        Launched on CoinBlast
      </h2>
      <LaunchList launches={launches} />
      {viewAllHref && total > launches.length && (
        <p className="mt-3 text-right text-sm">
          <Link
            href={viewAllHref}
            className="text-zinc-500 transition-colors hover:text-accent"
          >
            View all {total} launches →
          </Link>
        </p>
      )}
    </section>
  );
}
