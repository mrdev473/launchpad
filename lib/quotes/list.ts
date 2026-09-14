/**
 * Quote assets a Solana coin can trade against on the Raydium LaunchLab
 * curve. Every enabled entry was verified on mainnet on 2026-09-14: the
 * LaunchLab global config PDA for the mint exists (permissionless), and the
 * decimals / token program below match the mint account.
 *
 * Disabled entries are shown greyed with "soon" in the picker:
 *  - PreStocks carry a 0.5% transfer fee (curve amounts would drift);
 *  - Ondo Global Markets tokens have no LaunchLab config and no DEX liquidity;
 *  - SPCX (Backpack) has no LaunchLab config yet.
 */

export type QuoteCategory = "solana" | "stables" | "xstocks" | "ondo" | "prestocks" | "backpack" | "memes";

export interface QuoteAsset {
  mint: string;
  symbol: string;
  name: string;
  category: QuoteCategory;
  decimals: number;
  /** Which token program owns the mint. */
  program: "spl" | "token2022";
  /** Optional logo URL; initials otherwise. */
  icon?: string;
  enabled: boolean;
}

export const QUOTE_CATEGORIES: { id: QuoteCategory | "all"; label: string }[] = [
  { id: "all", label: "All" },
  { id: "solana", label: "Solana" },
  { id: "stables", label: "Stables" },
  { id: "xstocks", label: "xStocks" },
  { id: "backpack", label: "Backpack Securities" },
  { id: "prestocks", label: "PreStocks" },
  { id: "ondo", label: "Ondo" },
  { id: "memes", label: "Memes" },
];

export const SOL_MINT = "So11111111111111111111111111111111111111112";

export const SOL_QUOTE: QuoteAsset = { mint: SOL_MINT, symbol: "SOL", name: "Solana", category: "solana", decimals: 9, program: "spl", icon: "/quotes/SOL.png", enabled: true };

const x = (symbol: string, name: string, mint: string): QuoteAsset => ({ mint, symbol, name: `${name} xStock`, category: "xstocks", decimals: 8, program: "token2022", icon: `/quotes/${symbol}.png`, enabled: true });

export const QUOTE_ASSETS: QuoteAsset[] = [
  SOL_QUOTE,
  { mint: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", symbol: "USDC", name: "USD Coin", category: "stables", decimals: 6, program: "spl", icon: "/quotes/USDC.png", enabled: true },
  x("AAPLx", "Apple", "XsbEhLAtcf6HdfpFZ5xEMdqW8nfAvcsP5bdudRLJzJp"),
  x("TSLAx", "Tesla", "XsDoVfqeBukxuZHWhdvWHBhgEHjGNst4MLodqsJHzoB"),
  x("NVDAx", "NVIDIA", "Xsc9qvGR1efVDFGLrVsmkzv3qi45LTBjeUKSPmx9qEh"),
  x("SPYx", "SP500", "XsoCS1TfEyfFhfvj8EtZ528L3CaKBDBRqRapnBbDF2W"),
  x("GOOGLx", "Alphabet", "XsCPL9dNWBMvFtTmwcCA5v3xWPSMEBCszbQdiLLq6aN"),
  x("AMZNx", "Amazon", "Xs3eBt7uRfJX8QUs4suhyU8p2M6DoUDrJyWBa8LLZsg"),
  x("METAx", "Meta", "Xsa62P5mvPszXL1krVUnU5ar38bBSVcWAB6fmPCo5Zu"),
  x("MSFTx", "Microsoft", "XspzcW1PRtgf6Wj92HCiZdjzKCyFekVD8P5Ueh3dRMX"),
  { mint: "DKNGQFNGQmoBdXSRGKJ8tTu7uPDasw5JDcfMmWniNfow", symbol: "DKNG", name: "DraftKings - Backpack Securities", category: "backpack", decimals: 6, program: "token2022", icon: "/quotes/DKNG.svg", enabled: true },
  { mint: "AMC1qwR9KhiyrQBRPrxnfo4JfMeMZqEBvt5tgTytNNoc", symbol: "AMC", name: "AMC Entertainment - Backpack Securities", category: "backpack", decimals: 6, program: "token2022", icon: "/quotes/AMC.svg", enabled: true },
  { mint: "SPCXxcqXj6e5dJDVNovHN8744zkbhM2bYudU45BimGb", symbol: "SPCX", name: "SpaceX - Backpack Securities", category: "backpack", decimals: 6, program: "token2022", icon: "/quotes/SPCX.svg", enabled: false },
  { mint: "PreweJYECqtQwBtpxHL171nL2K6umo692gTm7Q3rpgF", symbol: "OPENAI", name: "OpenAI PreStock", category: "prestocks", decimals: 9, program: "token2022", icon: "/quotes/OPENAI.png", enabled: false },
  { mint: "Pren1FvFX6J3E4kXhJuCiAD5aDmGEb7qJRncwA8Lkhw", symbol: "ANTHROPIC", name: "Anthropic PreStock", category: "prestocks", decimals: 9, program: "token2022", icon: "/quotes/ANTHROPIC.png", enabled: false },
  { mint: "PreANxuXjsy2pvisWWMNB6YaJNzr7681wJJr2rHsfTh", symbol: "SPACEX", name: "SpaceX PreStock", category: "prestocks", decimals: 9, program: "token2022", icon: "/quotes/SPACEX.png", enabled: false },
  { mint: "123mYEnRLM2LLYsJW3K6oyYh8uP1fngj732iG638ondo", symbol: "AAPLon", name: "Apple - Ondo Global Markets", category: "ondo", decimals: 9, program: "token2022", icon: "/quotes/AAPLon.png", enabled: false },
  { mint: "KeGv7bsfR4MheC1CkmnAVceoApjrkvBhHYjWb67ondo", symbol: "TSLAon", name: "Tesla - Ondo Global Markets", category: "ondo", decimals: 9, program: "token2022", icon: "/quotes/TSLAon.png", enabled: false },
  { mint: "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263", symbol: "BONK", name: "Bonk", category: "memes", decimals: 5, program: "spl", icon: "/quotes/BONK.png", enabled: true },
  { mint: "EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm", symbol: "WIF", name: "dogwifhat", category: "memes", decimals: 6, program: "spl", icon: "/quotes/WIF.png", enabled: true },
  { mint: "7GCihgDB8fe6KNjn2MYtkzZcRjQy3t9GHdC8uHYmW2hr", symbol: "POPCAT", name: "Popcat", category: "memes", decimals: 9, program: "spl", icon: "/quotes/POPCAT.png", enabled: true },
  { mint: "6p6xgHyF7AeE6TZkSmFsko444wqoP15icUSqi2jfGiPN", symbol: "TRUMP", name: "OFFICIAL TRUMP", category: "memes", decimals: 6, program: "spl", icon: "/quotes/TRUMP.png", enabled: true },
];

export function findQuote(mint: string): QuoteAsset | undefined {
  return QUOTE_ASSETS.find((q) => q.mint === mint);
}

/** Quote for a mint, or a best-effort placeholder for coins made elsewhere. */
export function quoteOrUnknown(mint: string | null | undefined, decimals = 9): QuoteAsset {
  if (!mint) return SOL_QUOTE;
  return findQuote(mint) ?? { mint, symbol: mint.slice(0, 4), name: "Unknown quote", category: "solana", decimals, program: "spl", enabled: false };
}

export function isEnabledQuote(mint: string): boolean {
  return findQuote(mint)?.enabled === true;
}
