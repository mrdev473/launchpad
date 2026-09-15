"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { requestMetaPrefill } from "@/lib/meta-prefill";
import type { Meta, MetaResponse } from "@/lib/meta";
import { timeAgo } from "@/lib/time-ago";

function formatMarketCap(usd: number): string {
  if (usd >= 1_000_000) return `$${(usd / 1_000_000).toFixed(1)}M`;
  if (usd >= 1_000) return `$${(usd / 1_000).toFixed(1)}k`;
  return `$${Math.round(usd)}`;
}

const STORAGE_KEY = "coinblast:current-meta";

// Read once per page load — useSyncExternalStore needs a stable snapshot, and
// re-parsing JSON every render would return a fresh object each time.
let storedMeta: MetaResponse | null | undefined;

function readStoredMeta(): MetaResponse | null {
  if (storedMeta === undefined) {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      const parsed = raw ? (JSON.parse(raw) as MetaResponse) : null;
      storedMeta = parsed?.metas?.length ? parsed : null;
    } catch {
      storedMeta = null;
    }
  }
  return storedMeta;
}

// The stored value never changes during a page load, so nothing to subscribe to.
const noSubscription = () => () => {};

/**
 * Trending pump.fun themes, AI-clustered server-side from recent launches.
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
  const [top, ...rest] = metas;
  const img = (coin: { mint: string; image: string }) => (coin.image && !brokenImages.includes(coin.mint) ? `/api/logo?url=${encodeURIComponent(coin.image)}` : null);
  const broke = (mint: string) => setBrokenImages((prev) => (prev.includes(mint) ? prev : [...prev, mint]));
  const launchInto = (m: Meta) => requestMetaPrefill({ meta: m.name, description: `${m.name} — ${m.description}` });

  return (
    <section id="meta" className="mx-auto mt-10 max-w-6xl scroll-mt-24">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.2em] text-zinc-500">
            <span className="relative flex size-2">
              <span className="absolute inline-flex size-2 animate-ping rounded-full bg-accent opacity-75" />
              <span className="relative inline-flex size-2 rounded-full bg-accent" />
            </span>
            Live from pump.fun
          </p>
          <h2 className="mt-1 text-2xl font-extrabold tracking-tight sm:text-3xl">The current meta</h2>
        </div>
        {data && <p className="text-xs text-zinc-600">From the last ~1,000 launches · {timeAgo(data.generatedAt)} ago</p>}
      </div>

      {!data ? (
        <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <div key={i} className="card animate-pulse p-4">
              <div className="aspect-[2/1] rounded-xl bg-white/[0.05]" />
              <div className="mt-4 h-4 w-1/2 rounded bg-white/10" />
              <div className="mt-2 h-3 w-1/3 rounded bg-white/5" />
            </div>
          ))}
        </div>
      ) : (
        <>
          {top && (
            <div className="card card-hover mt-6 grid grid-cols-1 gap-5 overflow-hidden p-4 sm:grid-cols-[minmax(0,320px)_1fr] sm:p-5">
              <Mosaic coins={top.examples} img={img} broke={broke} />
              <div className="flex min-w-0 flex-col">
                <div className="flex items-center gap-2">
                  <span className="rounded-md bg-accent px-2 py-0.5 font-mono text-[11px] font-bold uppercase tracking-wider text-[#04170c]">#1 meta</span>
                  <span className="font-mono text-xs text-zinc-500">{top.strength}% of launch activity</span>
                </div>
                <h3 className="mt-3 text-3xl font-extrabold tracking-tight sm:text-4xl">{top.name}</h3>
                <ul className="mt-4 space-y-1.5">
                  {top.examples.slice(0, 4).map((coin) => (
                    <li key={coin.mint}>
                      <CoinRow coin={coin} src={img(coin)} onBroken={() => broke(coin.mint)} />
                    </li>
                  ))}
                </ul>
                <div className="mt-auto pt-5">
                  <Link href="/create#create" onClick={() => launchInto(top)} className="btn-primary h-11 px-5 text-[15px]">
                    Launch a coin in this meta
                  </Link>
                </div>
              </div>
            </div>
          )}

          <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {rest.map((m, i) => (
              <div key={m.name} className="card card-hover flex flex-col p-4">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[11px] text-zinc-500">#{i + 2}</span>
                  <span className="font-mono text-xs font-bold text-accent">{m.strength}%</span>
                </div>
                <div className="mt-3 flex -space-x-2.5">
                  {m.examples.slice(0, 4).map((coin) => (
                    <Avatar key={coin.mint} coin={coin} src={img(coin)} onBroken={() => broke(coin.mint)} className="size-12 ring-2 ring-[#0d0f0d]" />
                  ))}
                </div>
                <h3 className="mt-3 truncate text-lg font-bold tracking-tight">{m.name}</h3>
                {m.examples[0] && (
                  <p className="mt-0.5 truncate text-xs text-zinc-500">
                    Top coin <span className="font-mono font-semibold text-zinc-300">${m.examples[0].symbol}</span> · {formatMarketCap(m.examples[0].marketCap)}
                  </p>
                )}
                <Link href="/create#create" onClick={() => launchInto(m)} className="btn-secondary mt-4 h-10 text-[13px]">
                  Launch in this meta
                </Link>
              </div>
            ))}
          </div>
        </>
      )}
    </section>
  );
}

type CoinLike = { mint: string; symbol: string; name: string; image: string; marketCap: number };

function Avatar({ coin, src, onBroken, className = "" }: { coin: CoinLike; src: string | null; onBroken: () => void; className?: string }) {
  return src ? (
    /* eslint-disable-next-line @next/next/no-img-element */
    <img src={src} alt="" onError={onBroken} className={`shrink-0 rounded-full bg-white/[0.06] object-cover ${className}`} />
  ) : (
    <span className={`grid shrink-0 place-items-center rounded-full bg-white/10 text-xs font-bold text-zinc-300 ${className}`}>{coin.symbol.slice(0, 2).toUpperCase()}</span>
  );
}

/** Up to four coin pictures in a 2×2 block; fewer coins get bigger cells. */
function Mosaic({ coins, img, broke }: { coins: CoinLike[]; img: (c: CoinLike) => string | null; broke: (mint: string) => void }) {
  const pics = coins.slice(0, 4);
  const cols = pics.length >= 4 ? "grid-cols-2" : pics.length === 3 ? "grid-cols-2" : pics.length === 2 ? "grid-cols-2" : "grid-cols-1";
  return (
    <div className={`grid aspect-square w-full gap-1.5 overflow-hidden rounded-xl ${cols}`}>
      {pics.map((coin, i) => {
        const src = img(coin);
        const span = pics.length === 3 && i === 0 ? "col-span-2 aspect-[2/1]" : "aspect-square";
        return (
          <a key={coin.mint} href={`https://pump.fun/coin/${coin.mint}`} target="_blank" rel="noopener noreferrer" className={`relative block overflow-hidden rounded-lg bg-white/[0.04] ${span}`} title={`${coin.name} · ${formatMarketCap(coin.marketCap)}`}>
            {src ? (
              /* eslint-disable-next-line @next/next/no-img-element */
              <img src={src} alt="" onError={() => broke(coin.mint)} className="size-full object-cover" />
            ) : (
              <span className="grid size-full place-items-center text-2xl font-extrabold text-zinc-500">{coin.symbol.slice(0, 2).toUpperCase()}</span>
            )}
            <span className="absolute bottom-1.5 left-1.5 rounded-md bg-black/70 px-1.5 py-0.5 font-mono text-[10px] font-bold text-zinc-100 backdrop-blur">${coin.symbol}</span>
          </a>
        );
      })}
    </div>
  );
}

function CoinRow({ coin, src, onBroken }: { coin: CoinLike; src: string | null; onBroken: () => void }) {
  return (
    <a href={`https://pump.fun/coin/${coin.mint}`} target="_blank" rel="noopener noreferrer" className="flex items-center gap-2.5 rounded-lg px-1 py-1 text-sm transition-colors hover:bg-white/[0.04]">
      <Avatar coin={coin} src={src} onBroken={onBroken} className="size-7" />
      <span className="shrink-0 font-mono text-xs font-bold text-accent">${coin.symbol}</span>
      <span className="min-w-0 flex-1 truncate text-zinc-400">{coin.name}</span>
      <span className="shrink-0 font-mono text-xs text-zinc-500">{formatMarketCap(coin.marketCap)}</span>
    </a>
  );
}
