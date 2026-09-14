/**
 * Quote assets a Solana coin can trade against. Only entries with
 * `enabled: true` are selectable; the rest are shown greyed with "soon".
 * Mints are verified before they are enabled (see docs/quote-assets.md).
 */

export type QuoteCategory = "solana" | "xstocks" | "ondo" | "prestocks" | "backpack" | "memes";

export interface QuoteAsset {
  mint: string;
  symbol: string;
  name: string;
  category: QuoteCategory;
  decimals: number;
  /** Optional logo URL; initials otherwise. */
  icon?: string;
  enabled: boolean;
  /** Meteora DBC partner config for this quote (created with scripts/dbc/create-config.ts). SOL uses LaunchLab instead. */
  dbcConfig?: string;
}

export const QUOTE_CATEGORIES: { id: QuoteCategory | "all"; label: string }[] = [
  { id: "all", label: "All" },
  { id: "solana", label: "Solana" },
  { id: "xstocks", label: "xStocks" },
  { id: "ondo", label: "Ondo" },
  { id: "prestocks", label: "PreStocks" },
  { id: "backpack", label: "Backpack Securities" },
  { id: "memes", label: "Memes" },
];

export const SOL_QUOTE: QuoteAsset = {
  mint: "So11111111111111111111111111111111111111112",
  symbol: "SOL",
  name: "Solana",
  category: "solana",
  decimals: 9,
  enabled: true,
};

/** Filled in as each token is verified on-chain (mint, decimals, token program, transfer rules). */
export const QUOTE_ASSETS: QuoteAsset[] = [SOL_QUOTE];

export function findQuote(mint: string): QuoteAsset | undefined {
  return QUOTE_ASSETS.find((q) => q.mint === mint);
}
