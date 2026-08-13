"use client";

import { useEffect, useState } from "react";
import {
  loadMyTokens,
  removeMyToken,
  MY_TOKENS_EVENT,
  type MyToken,
} from "@/lib/my-tokens";
import { xIntentUrl } from "@/app/coin/[mint]/share-actions";
import { explorerUrl } from "@/lib/network";
import { useNetwork } from "./solana-providers";

/** Coins created on this device (localStorage), shown on the homepage. */
export function MyCoins() {
  const { network } = useNetwork();
  const [tokens, setTokens] = useState<MyToken[]>([]);
  const [copied, setCopied] = useState<string | null>(null);
  const [brokenImages, setBrokenImages] = useState<string[]>([]);

  // localStorage is client-only: load after mount, refresh on changes.
  useEffect(() => {
    const refresh = () =>
      setTokens(loadMyTokens().filter((t) => t.network === network));
    refresh();
    window.addEventListener(MY_TOKENS_EVENT, refresh);
    return () => window.removeEventListener(MY_TOKENS_EVENT, refresh);
  }, [network]);

  if (tokens.length === 0) return null;

  return (
    <section id="my-coins" className="mx-auto mt-20 max-w-4xl">
      <p className="font-mono text-xs uppercase tracking-[0.2em] text-zinc-500">
        Your coins
      </p>
      <div className="mt-3 flex items-baseline justify-between gap-4">
        <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">
          Created on this device
        </h2>
        <p className="text-xs text-zinc-600">
          Saved in your browser only — clearing site data removes the list, not
          your coins.
        </p>
      </div>
      <ul className="mt-6 grid gap-4 sm:grid-cols-2">
        {tokens.map((t) => (
          <li
            key={t.mint}
            className="group relative rounded-xl border border-white/10 bg-white/[0.03] p-5 transition-colors hover:border-accent/30"
          >
            <button
              type="button"
              onClick={() => removeMyToken(t.mint)}
              title="Remove from this list (the coin itself is unaffected)"
              className="absolute right-3 top-3 hidden size-6 place-items-center rounded-full text-zinc-600 transition-colors hover:bg-white/10 hover:text-zinc-300 group-hover:grid"
            >
              ✕
            </button>
            <div className="flex items-center gap-3">
              {t.image && !brokenImages.includes(t.mint) ? (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  src={t.image}
                  alt=""
                  onError={() => setBrokenImages((prev) => [...prev, t.mint])}
                  className="size-10 rounded-full object-cover ring-1 ring-white/10"
                />
              ) : (
                <span className="grid size-10 place-items-center rounded-full bg-white/10 text-sm font-bold text-zinc-300">
                  {t.symbol.slice(0, 1)}
                </span>
              )}
              <div className="min-w-0">
                <p className="truncate font-semibold">
                  {t.name}{" "}
                  <span className="font-mono text-accent">${t.symbol}</span>
                </p>
                <p className="text-xs text-zinc-600">
                  {new Date(t.createdAt).toLocaleDateString()}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                navigator.clipboard.writeText(t.mint);
                setCopied(t.mint);
                setTimeout(() => setCopied(null), 1500);
              }}
              title="Copy mint address"
              className="mt-3 w-full truncate rounded-lg border border-white/10 bg-black/40 px-3 py-2 text-left font-mono text-xs text-zinc-400 transition-colors hover:border-accent/40"
            >
              {copied === t.mint ? "Copied ✓" : t.mint}
            </button>
            <div className="mt-3 flex flex-wrap gap-2 text-xs">
              <a
                className="btn-secondary px-3 py-1.5 text-xs"
                href={`/coin/${t.mint}`}
              >
                View coin page →
              </a>
              <a
                className="btn-secondary px-3 py-1.5 text-xs"
                href={xIntentUrl(t.symbol, t.mint)}
                target="_blank"
                rel="noopener noreferrer"
              >
                Share on X ↗
              </a>
              <a
                className="btn-secondary px-3 py-1.5 text-xs"
                href={explorerUrl(`token/${t.mint}`, t.network)}
                target="_blank"
                rel="noopener noreferrer"
              >
                Solscan ↗
              </a>
              <a
                className="btn-secondary px-3 py-1.5 text-xs"
                href={`/liquidity?mint=${t.mint}`}
              >
                Create pool
              </a>
              <a
                className="btn-secondary px-3 py-1.5 text-xs"
                href={`/liquidity?tab=withdraw&mint=${t.mint}`}
              >
                Withdraw liquidity
              </a>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
