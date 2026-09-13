"use client";

import { useState } from "react";

/** Our own brand icon must never stand in for a coin. */
function isPlaceholder(src: string | null | undefined): boolean {
  return !src || /\/icon\.svg(\?|$)/.test(src);
}

/** Stable pastel hue per mint so a coin without a logo still looks like itself. */
function hueOf(key: string): number {
  let h = 0;
  for (let i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) >>> 0;
  return h % 360;
}

/**
 * Coin avatar: the uploaded logo, or — when there is none, it is our own
 * brand icon, or it fails to load — a colored disc with the ticker's initials.
 */
export function CoinLogo({
  src,
  symbol,
  mint,
  className = "size-10",
  ring = "",
}: {
  src: string | null | undefined;
  symbol: string;
  mint: string;
  className?: string;
  ring?: string;
}) {
  const [broken, setBroken] = useState(false);
  if (isPlaceholder(src) || broken) {
    const hue = hueOf(mint);
    const initials = (symbol || "?").replace(/[^a-z0-9]/gi, "").slice(0, 2).toUpperCase() || "?";
    return (
      <span
        className={`grid shrink-0 place-items-center rounded-full font-mono font-bold leading-none text-white/90 ${className} ${ring}`}
        style={{
          background: `linear-gradient(160deg, hsl(${hue} 70% 46%), hsl(${(hue + 40) % 360} 70% 30%))`,
          fontSize: "0.42em",
          boxShadow: "inset 0 1px 0 rgba(255,255,255,0.25)",
        }}
        aria-hidden
      >
        {initials}
      </span>
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src!} alt="" className={`shrink-0 rounded-full object-cover ${className} ${ring}`} onError={() => setBroken(true)} />
  );
}
