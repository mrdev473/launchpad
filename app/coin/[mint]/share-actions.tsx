"use client";

import { useState } from "react";

/** Canonical share URL — always the production domain so shared links work
 *  regardless of where the page was rendered. */
export function coinShareUrl(mint: string): string {
  return `https://coinblast.fun/coin/${mint}`;
}

export function xIntentUrl(symbol: string, mint: string): string {
  const text = `$${symbol.toUpperCase()} just launched on CoinBlast 🚀`;
  return `https://x.com/intent/post?text=${encodeURIComponent(
    text
  )}&url=${encodeURIComponent(coinShareUrl(mint))}`;
}

export function ShareActions({
  mint,
  symbol,
}: {
  mint: string;
  symbol: string;
}) {
  const [copied, setCopied] = useState(false);

  return (
    <div className="mt-6">
      <button
        type="button"
        onClick={() => {
          navigator.clipboard.writeText(mint);
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        }}
        className="w-full truncate rounded-lg border border-white/10 bg-zinc-950/60 px-4 py-3 font-mono text-xs text-zinc-300 transition-colors hover:border-pos/40"
        title="Copy mint address"
      >
        {copied ? "Copied ✓" : mint}
      </button>
      <div className="mt-4 flex flex-wrap justify-center gap-3">
        <a
          className="btn-primary px-5 py-2.5 text-sm"
          href={xIntentUrl(symbol, mint)}
          target="_blank"
          rel="noopener noreferrer"
        >
          Share on X ↗
        </a>
      </div>
    </div>
  );
}
