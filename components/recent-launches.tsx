"use client";

import { useEffect, useState } from "react";
import { useWallet } from "@solana/wallet-adapter-react";
import { explorerUrl } from "@/lib/network";
import type { Launch } from "@/app/api/launches/route";

function timeAgo(ts: number): string {
  const s = Math.max(1, Math.floor((Date.now() - ts) / 1000));
  if (s < 60) return `${s}s`;
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86400) return `${Math.floor(s / 3600)}h`;
  return `${Math.floor(s / 86400)}d`;
}

/**
 * Personal launch history for the connected wallet. Entries are verified
 * on-chain by the API (mint exists + creator holds it). Renders nothing when
 * no wallet is connected or the wallet has no launches.
 */
export function RecentLaunches() {
  const { publicKey } = useWallet();
  const [launches, setLaunches] = useState<Launch[]>([]);

  useEffect(() => {
    if (!publicKey) {
      setLaunches([]);
      return;
    }
    fetch(`/api/launches?creator=${publicKey.toBase58()}`)
      .then((r) => r.json())
      .then((d) => setLaunches(d.launches ?? []))
      .catch(() => {});
  }, [publicKey]);

  if (!launches.length) return null;

  return (
    <section className="mx-auto mt-16 max-w-xl">
      <h2 className="mb-3 flex items-center gap-2.5 font-mono text-xs uppercase tracking-[0.2em] text-zinc-500">
        <span className="relative flex size-2">
          <span className="absolute inline-flex size-2 animate-ping rounded-full bg-accent opacity-75" />
          <span className="relative inline-flex size-2 rounded-full bg-accent" />
        </span>
        Your launches
      </h2>
      <ul className="divide-y divide-white/5 rounded-xl border border-white/10 bg-white/[0.03]">
        {launches.map((l) => (
          <li key={l.mint}>
            <a
              href={explorerUrl(`token/${l.mint}`, l.network)}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-3 px-4 py-2.5 text-sm transition-colors hover:bg-pos/5"
            >
              <span className="w-12 shrink-0 font-mono text-xs text-zinc-600">
                [{timeAgo(l.createdAt)}]
              </span>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={l.image}
                alt=""
                className="size-6 rounded-full bg-white/5 object-cover"
              />
              <span className="shrink-0 font-mono font-bold text-pos">${l.symbol}</span>
              <span className="min-w-0 flex-1 truncate text-zinc-400">
                {l.name}
              </span>
              {l.network === "devnet" && (
                <span className="shrink-0 rounded border border-white/10 px-1.5 py-0.5 text-[10px] uppercase text-zinc-600">
                  devnet
                </span>
              )}
              <span className="shrink-0 text-xs text-zinc-600">
                solscan ↗
              </span>
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}
