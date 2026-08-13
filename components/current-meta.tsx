"use client";

import { useEffect, useState } from "react";
import { requestMetaPrefill } from "@/lib/meta-prefill";
import type { Meta, MetaResponse } from "@/lib/meta";

function timeAgo(ts: number): string {
  const s = Math.max(1, Math.floor((Date.now() - ts) / 1000));
  if (s < 60) return `${s}s`;
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86400) return `${Math.floor(s / 3600)}h`;
  return `${Math.floor(s / 86400)}d`;
}

function formatMarketCap(usd: number): string {
  if (usd >= 1_000_000) return `$${(usd / 1_000_000).toFixed(1)}M`;
  if (usd >= 1_000) return `$${(usd / 1_000).toFixed(1)}k`;
  return `$${Math.round(usd)}`;
}

/**
 * Trending pump.fun themes, AI-clustered server-side from recent launches.
 * Hides itself entirely when the API has no data (no key / upstream down).
 */
export function CurrentMeta() {
  const [metas, setMetas] = useState<Meta[]>([]);
  const [generatedAt, setGeneratedAt] = useState(0);
  const [state, setState] = useState<"loading" | "ready" | "hidden">(
    "loading"
  );
  const [brokenImages, setBrokenImages] = useState<string[]>([]);

  useEffect(() => {
    fetch("/api/meta")
      .then((r) => r.json())
      .then((d: MetaResponse) => {
        if (d.metas?.length) {
          setMetas(d.metas);
          setGeneratedAt(d.generatedAt);
          setState("ready");
        } else {
          setState("hidden");
        }
      })
      .catch(() => setState("hidden"));
  }, []);

  if (state === "hidden") return null;

  return (
    <section id="meta" className="mx-auto mt-24 max-w-4xl scroll-mt-24">
      <p className="flex items-center gap-2.5 font-mono text-xs uppercase tracking-[0.2em] text-zinc-500">
        <span className="relative flex size-2">
          <span className="absolute inline-flex size-2 animate-ping rounded-full bg-accent opacity-75" />
          <span className="relative inline-flex size-2 rounded-full bg-accent" />
        </span>
        Live from pump.fun
      </p>
      <div className="mt-3 flex items-baseline justify-between gap-4">
        <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">
          The current meta
        </h2>
        {state === "ready" && (
          <p className="shrink-0 text-xs text-zinc-600">
            AI-clustered from the last ~1,000 launches · updated{" "}
            {timeAgo(generatedAt)} ago
          </p>
        )}
      </div>
      <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {state === "loading"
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
                        href={`https://pump.fun/coin/${coin.mint}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex items-center gap-2 text-sm transition-colors hover:text-zinc-200"
                      >
                        {coin.image && !brokenImages.includes(coin.mint) ? (
                          /* eslint-disable-next-line @next/next/no-img-element */
                          <img
                            src={coin.image}
                            alt=""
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
                <a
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
                </a>
              </div>
            ))}
      </div>
    </section>
  );
}
