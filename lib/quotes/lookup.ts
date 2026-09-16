/** Symbol and decimals for a quote mint, for money that is stored in raw units. */

import { QUOTE_ASSETS, SOL_MINT } from "@/lib/quotes/list";

export interface QuoteInfo {
  mint: string;
  symbol: string;
  decimals: number;
}

const BY_MINT = new Map(QUOTE_ASSETS.map((q) => [q.mint, q]));

/** Unknown mints fall back to 9 decimals and a shortened address as the symbol. */
export function quoteInfo(mint: string | null | undefined): QuoteInfo {
  const m = mint ?? SOL_MINT;
  const q = BY_MINT.get(m);
  if (q) return { mint: m, symbol: q.symbol, decimals: q.decimals };
  return { mint: m, symbol: `${m.slice(0, 4)}…`, decimals: 9 };
}

export function toUi(raw: string | bigint | number | null | undefined, decimals: number): number {
  return Number(raw ?? 0) / 10 ** decimals;
}

/** SOL first, then by dollar value. */
export function sortMoney<T extends { symbol: string; usd: number }>(rows: T[]): T[] {
  return [...rows].sort((a, b) => (a.symbol === "SOL" ? -1 : b.symbol === "SOL" ? 1 : b.usd - a.usd));
}
