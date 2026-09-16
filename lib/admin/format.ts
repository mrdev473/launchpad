/** Money formatting for the admin pages: always the amount with its currency. */

import type { Money } from "@/lib/revenue";

/** SOL gets 4 decimals, dollar-pegged and stock tokens 2, everything else up to 4. */
export function fmtAmount(amount: number, symbol: string): string {
  const digits = symbol === "SOL" ? 4 : 2;
  const s = amount.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits });
  return `${s} ${symbol}`;
}

/** "≈ $12.34" or "" when the dollar value is unknown. */
export function approxUsd(usd: number): string {
  if (!usd) return "";
  return `≈ $${usd.toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
}

/** Every non-SOL currency in a per-currency list, as one line. */
export function othersLine(rows: Money[]): string {
  const others = rows.filter((r) => r.symbol !== "SOL" && r.amount > 0);
  if (!others.length) return "";
  return "+ " + others.map((r) => fmtAmount(r.amount, r.symbol)).join(" · ");
}
