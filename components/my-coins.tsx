"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useWallet } from "@solana/wallet-adapter-react";
import {
  loadMyTokens,
  removeMyToken,
  MY_TOKENS_EVENT,
  type MyToken,
} from "@/lib/my-tokens";
import type { Launch } from "@/lib/launches";
import { xIntentUrl } from "@/app/coin/[mint]/share-actions";
import { explorerUrl } from "@/lib/network";
import { useNetwork } from "./solana-providers";

/** One coin the visitor launched, whatever the source. */
interface OwnedCoin {
  mint: string;
  name: string;
  symbol: string;
  image: string | null;
  network: MyToken["network"];
  createdAt: number;
  /** True when the entry lives in this browser's localStorage (removable). */
  onDevice: boolean;
}

/**
 * The visitor's own launches, merged from two sources: coins created in this
 * browser (localStorage) and launches recorded for the connected wallet
 * (verified on-chain by the API). One section, deduped by mint.
 */
export function MyCoins({
  liquidityHrefBase = "/liquidity",
}: {
  liquidityHrefBase?: string;
} = {}) {
  const { network } = useNetwork();
  const { publicKey } = useWallet();
  const [local, setLocal] = useState<MyToken[]>([]);
  const [walletLaunches, setWalletLaunches] = useState<Launch[]>([]);
  const [copied, setCopied] = useState<string | null>(null);
  const [brokenImages, setBrokenImages] = useState<string[]>([]);

  // localStorage is client-only: load after mount, refresh on changes.
  useEffect(() => {
    let cancelled = false;
    const refresh = () => {
      if (!cancelled) {
        setLocal(loadMyTokens().filter((t) => t.network === network));
      }
    };
    Promise.resolve().then(refresh);
    window.addEventListener(MY_TOKENS_EVENT, refresh);
    return () => {
      cancelled = true;
      window.removeEventListener(MY_TOKENS_EVENT, refresh);
    };
  }, [network]);

  useEffect(() => {
    let cancelled = false;
    if (!publicKey) {
      Promise.resolve().then(() => {
        if (!cancelled) setWalletLaunches([]);
      });
      return () => {
        cancelled = true;
      };
    }
    fetch(`/api/launches?creator=${publicKey.toBase58()}&network=${network}`)
      .then((r) => r.json())
      .then((d) => {
        if (!cancelled) setWalletLaunches(d.launches ?? []);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [publicKey, network]);

  const coins = useMemo<OwnedCoin[]>(() => {
    const byMint = new Map<string, OwnedCoin>();
    for (const l of walletLaunches) {
      byMint.set(l.mint, { ...l, onDevice: false });
    }
    // Device entries win: same coin, but removable from the list.
    for (const t of local) {
      byMint.set(t.mint, { ...t, onDevice: true });
    }
    return [...byMint.values()].sort((a, b) => b.createdAt - a.createdAt);
  }, [local, walletLaunches]);

  if (coins.length === 0) return null;

  return (
    <section id="my-coins" className="mx-auto mt-20 max-w-4xl">
      <p className="font-mono text-xs uppercase tracking-[0.2em] text-zinc-500">
        Your coins
      </p>
      <div className="mt-3 flex items-baseline justify-between gap-4">
        <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">
          Your launches
        </h2>
        <p className="text-xs text-zinc-600">
          Coins created in this browser, plus launches recorded for your
          connected wallet.
        </p>
      </div>
      <ul className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2">
        {coins.map((t) => (
          <li
            key={t.mint}
            className="group relative rounded-xl border border-white/[0.07] bg-[#12151b] p-5 transition-colors hover:border-white/[0.15]"
          >
            {t.onDevice && (
              <button
                type="button"
                onClick={() => removeMyToken(t.mint)}
                title="Remove from this list (the coin itself is unaffected)"
                className="absolute right-3 top-3 grid size-6 place-items-center rounded-md text-zinc-600 transition-colors hover:bg-white/10 hover:text-zinc-300 sm:hidden sm:group-hover:grid"
              >
                ✕
              </button>
            )}
            <div className="flex items-center gap-3">
              {t.image && !brokenImages.includes(t.mint) ? (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  src={t.image}
                  alt=""
                  onError={() => setBrokenImages((prev) => [...prev, t.mint])}
                  className="size-10 rounded-lg border border-white/10 object-cover"
                />
              ) : (
                <span className="grid size-10 place-items-center rounded-lg border border-white/10 bg-[#1a1e26] text-sm font-bold text-zinc-300">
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
              className="mt-3 w-full truncate rounded-lg border border-white/[0.07] bg-[#0e1116] px-3 py-2 text-left font-mono text-xs text-zinc-400 transition-colors hover:border-white/20"
            >
              {copied === t.mint ? "Copied ✓" : t.mint}
            </button>
            <div className="mt-3 flex flex-wrap gap-2 text-xs">
              <Link
                className="btn-secondary px-3 py-1.5 text-xs"
                href={`/coin/${t.mint}`}
              >
                View coin page →
              </Link>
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
              <Link
                className="btn-secondary px-3 py-1.5 text-xs"
                href={`${liquidityHrefBase}?mint=${t.mint}`}
              >
                Create pool
              </Link>
              <Link
                className="btn-secondary px-3 py-1.5 text-xs"
                href={`${liquidityHrefBase}?tab=withdraw&mint=${t.mint}`}
              >
                Withdraw liquidity
              </Link>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
