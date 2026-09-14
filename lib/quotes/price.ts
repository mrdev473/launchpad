/**
 * USD prices of quote assets from Jupiter's price API (v3), batched and
 * cached for a minute. SOL keeps its own helper in lib/token-data.ts; this
 * one covers everything a coin can be paired with.
 */

import { unstable_cache } from "next/cache";
import { SOL_MINT } from "./list";

const JUP = "https://lite-api.jup.ag/price/v3";

/** Uncached (jobs / scripts). Missing prices come back as 0. */
export async function fetchQuotePricesUsd(mints: string[]): Promise<Record<string, number>> {
  const out: Record<string, number> = {};
  const unique = [...new Set(mints)];
  for (let i = 0; i < unique.length; i += 50) {
    const chunk = unique.slice(i, i + 50);
    const res = await fetch(`${JUP}?ids=${chunk.join(",")}`, { cache: "no-store" });
    if (!res.ok) continue;
    const data = (await res.json()) as Record<string, { usdPrice?: number }>;
    for (const m of chunk) out[m] = Number(data[m]?.usdPrice ?? 0) || 0;
  }
  return out;
}

export async function fetchQuotePriceUsd(mint: string): Promise<number> {
  return (await fetchQuotePricesUsd([mint]))[mint] ?? 0;
}

/** Cached one minute (request handlers and pages). */
export const getQuotePriceUsd = unstable_cache(fetchQuotePriceUsd, ["quote-price-usd"], { revalidate: 60 });

export { SOL_MINT };
