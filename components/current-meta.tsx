"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { requestMetaPrefill } from "@/lib/meta-prefill";
import type { Meta, MetaResponse } from "@/lib/meta";
import { timeAgo } from "@/lib/time-ago";

function formatMarketCap(usd: number): string {
  if (!Number.isFinite(usd)) return "";
  if (usd >= 1_000_000) return `$${(usd / 1_000_000).toFixed(1)}M`;
  if (usd >= 1_000) return `$${(usd / 1_000).toFixed(1)}k`;
  return `$${Math.round(usd)}`;
}

const STORAGE_KEY = "coinblast:current-meta-v2";

// Read once per page load — useSyncExternalStore needs a stable snapshot, and
// re-parsing JSON every render would return a fresh object each time.
let storedMeta: MetaResponse | null | undefined;

function readStoredMeta(): MetaResponse | null {
  if (storedMeta === undefined) {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      const parsed = raw ? (JSON.parse(raw) as MetaResponse) : null;
      // Never show a stale snapshot as "live" — drop anything older than a day.
      const fresh = Date.now() - (parsed?.generatedAt ?? 0) < 24 * 60 * 60 * 1000;
      storedMeta = parsed?.metas?.length && fresh ? parsed : null;
    } catch {
      storedMeta = null;
    }
  }
  return storedMeta;
}

// The stored value never changes during a page load, so nothing to subscribe to.
const noSubscription = () => () => {};

/**
 * Trending pump.fun / bonk.fun themes, AI-clustered server-side from recent launches.
 * Shows the last known result (kept in localStorage) while a fresh one is
 * fetched — a cold server cache can take a while to recompute. Hides itself
 * only when there is no data at all (first visit + no key / upstream down).
 */
export function CurrentMeta() {
  const stored = useSyncExternalStore(
    noSubscription,
    readStoredMeta,
    // Server render has no localStorage; hydrate as loading, then re-render.
    () => null
  );
  const [live, setLive] = useState<MetaResponse | null>(null);
  const [failed, setFailed] = useState(false);
  const [brokenImages, setBrokenImages] = useState<string[]>([]);

  useEffect(() => {
    fetch("/api/meta")
      .then((r) => r.json())
      .then((d: MetaResponse) => {
        if (d.metas?.length) {
          setLive(d);
          try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(d));
          } catch {
            // Storage full or blocked — showing live data still works.
          }
        } else {
          setFailed(true);
        }
      })
      .catch(() => setFailed(true));
  }, []);

  const data = live ?? stored;
  if (!data && failed) return null;

  const metas: Meta[] = data?.metas ?? [];

  return (
    <section id="meta" className="mx-auto mt-24 max-w-4xl scroll-mt-24">
      <p className="flex items-center gap-2.5 font-mono text-xs uppercase tracking-[0.2em] text-zinc-500">
        <span className="relative flex size-2">
          <span className="absolute inline-flex size-2 animate-ping rounded-full bg-accent opacity-75" />
          <span className="relative inline-flex size-2 rounded-full bg-accent" />
        </span>
        Live from pump.fun &amp; bonk.fun
      </p>
      <div className="mt-3 flex flex-col gap-1 sm:flex-row sm:items-baseline sm:justify-between sm:gap-4">
        <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">
          The current meta
        </h2>
        {data && (
          <p className="text-xs text-zinc-600 sm:shrink-0">
            AI-clustered from trending &amp; new launches · updated{" "}
            {timeAgo(data.generatedAt)} ago
          </p>
        )}
      </div>
      <div className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {!data
          ? [0, 1, 2].map((i) => (
              <div
                key={i}
                className="animate-pulse rounded-xl border border-white/10 bg-white/[0.03] p-6"
              >
                <div className="h-4 w-24 rounded bg-white/10" />
                <div className="mt-3 h-1 rounded-full bg-white/10" />
                <div className="mt-4 h-3 w-full rounded bg-white/5" />
                <div className="mt-2 h-3 w-2/3 rounded bg-white/5" />
                <div className="mt-5 flex gap-2">
                  <div className="size-6 rounded-full bg-white/10" />
                  <div className="size-6 rounded-full bg-white/10" />
                  <div className="size-6 rounded-full bg-white/10" />
                </div>
              </div>
            ))
          : metas.map((m) => (
              <div
                key={m.name}
                className="flex flex-col rounded-xl border border-white/10 bg-white/[0.03] p-6 transition-colors hover:border-accent/30"
              >
                <div className="flex items-baseline justify-between gap-3">
                  <h3 className="font-semibold">{m.name}</h3>
                  <span className="shrink-0 font-mono text-xs font-bold text-accent">
                    {m.strength}%
                  </span>
                </div>
                <div className="mt-3 h-1 rounded-full bg-white/10">
                  <div
                    className="h-1 rounded-full bg-accent"
                    style={{ width: `${m.strength}%` }}
                  />
                </div>
                <p className="mt-4 text-sm leading-relaxed text-zinc-400">
                  {m.description}
                </p>
                <ul className="mt-4 flex-1 space-y-2">
                  {m.examples.map((coin) => (
                    <li key={coin.mint}>
                      <a
                        href={
                          coin.mint.endsWith("bonk")
                            ? `https://letsbonk.fun/token/${coin.mint}`
                            : `https://pump.fun/coin/${coin.mint}`
                        }
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex items-center gap-2 text-sm transition-colors hover:text-zinc-200"
                      >
                        {coin.image && !brokenImages.includes(coin.mint) ? (
                          /* eslint-disable-next-line @next/next/no-img-element */
                          <img
                            src={`/api/logo?url=${encodeURIComponent(coin.image)}`}
                            alt=""
                            loading="lazy"
                            onError={() =>
                              setBrokenImages((prev) => [...prev, coin.mint])
                            }
                            className="size-6 rounded-full bg-white/5 object-cover"
                          />
                        ) : (
                          <span className="grid size-6 shrink-0 place-items-center rounded-full bg-white/10 text-[10px] font-bold text-zinc-300">
                            {coin.symbol.slice(0, 1)}
                          </span>
                        )}
                        <span className="shrink-0 font-mono text-xs font-bold text-accent">
                          ${coin.symbol}
                        </span>
                        <span className="min-w-0 flex-1 truncate text-zinc-400">
                          {coin.name}
                        </span>
                        <span className="shrink-0 text-xs text-zinc-600">
                          {formatMarketCap(coin.marketCap)}
                        </span>
                      </a>
                    </li>
                  ))}
                </ul>
                <Link
                  href="/#create"
                  onClick={() =>
                    requestMetaPrefill({
                      meta: m.name,
                      description: `${m.name} — ${m.description}`,
                    })
                  }
                  className="btn-secondary mt-5 px-4 py-2 text-center text-xs"
                >
                  Launch a coin in this meta →
                </Link>
              </div>
            ))}
      </div>
    </section>
  );
}
