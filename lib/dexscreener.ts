/**
 * Trending / new pump.fun coins via DexScreener's public API.
 *
 * pump.fun's own frontend API now sits behind a Cloudflare bot check that
 * rejects server requests (403 "Just a moment..."), so Copy Coins and the
 * current-meta analysis read pump.fun coins from DexScreener instead.
 * Docs: https://docs.dexscreener.com/api/reference (60 req/min on these).
 * Server-only.
 */

const DEX_API = "https://api.dexscreener.com";

export interface DexCoin {
  mint: string;
  name: string;
  symbol: string;
  description: string;
  image: string;
  marketCapUsd: number;
  createdAt: number;
  volume24hUsd: number;
  website?: string;
  twitter?: string;
  telegram?: string;
}

interface ListedToken {
  chainId: string;
  tokenAddress: string;
  description?: string;
}

interface DexPair {
  chainId: string;
  baseToken: { address: string; name: string; symbol: string };
  marketCap?: number;
  fdv?: number;
  pairCreatedAt?: number;
  liquidity?: { usd?: number };
  volume?: { h24?: number };
  info?: {
    imageUrl?: string;
    websites?: { url: string }[];
    socials?: { type: string; url: string }[];
  };
}

async function getJson<T>(path: string): Promise<T> {
  const res = await fetch(`${DEX_API}${path}`, {
    cache: "no-store",
    headers: { accept: "application/json" },
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`dexscreener ${res.status} ${path}`);
  return (await res.json()) as T;
}

const isPumpMint = (t: ListedToken) =>
  t.chainId === "solana" && t.tokenAddress.endsWith("pump");

/** Pair data for up to 30 mints per request; keeps the deepest pair per mint. */
async function fetchPairs(mints: string[]): Promise<Map<string, DexPair>> {
  const chunks: string[][] = [];
  for (let i = 0; i < mints.length; i += 30) chunks.push(mints.slice(i, i + 30));
  const results = await Promise.all(
    chunks.map((c) =>
      getJson<DexPair[]>(`/tokens/v1/solana/${c.join(",")}`).catch(() => [])
    )
  );
  const best = new Map<string, DexPair>();
  for (const pair of results.flat()) {
    const mint = pair?.baseToken?.address;
    if (!mint) continue;
    const prev = best.get(mint);
    if (!prev || (pair.liquidity?.usd ?? 0) > (prev.liquidity?.usd ?? 0)) {
      best.set(mint, pair);
    }
  }
  return best;
}

/**
 * pump.fun coins from DexScreener. "trending" = most-boosted + recently
 * boosted, ordered by 24h volume; "new" = newest token profiles first.
 */
export async function fetchPumpCoinsFromDex(
  tab: "trending" | "new"
): Promise<DexCoin[]> {
  const lists =
    tab === "new"
      ? ["/token-profiles/latest/v1", "/token-boosts/latest/v1"]
      : ["/token-boosts/top/v1", "/token-boosts/latest/v1", "/token-profiles/latest/v1"];
  const listed = (
    await Promise.all(
      lists.map((p) => getJson<ListedToken[]>(p).catch(() => [] as ListedToken[]))
    )
  ).flat();
  if (listed.length === 0) throw new Error("dexscreener returned no tokens");

  const order: string[] = [];
  const descriptions = new Map<string, string>();
  for (const t of listed) {
    if (!t?.tokenAddress || !isPumpMint(t) || descriptions.has(t.tokenAddress)) continue;
    order.push(t.tokenAddress);
    descriptions.set(t.tokenAddress, t.description ?? "");
  }

  const pairs = await fetchPairs(order);
  const coins: DexCoin[] = [];
  for (const mint of order) {
    const pair = pairs.get(mint);
    if (!pair) continue;
    const social = (type: string) =>
      pair.info?.socials?.find((s) => s.type === type)?.url || undefined;
    coins.push({
      mint,
      name: pair.baseToken.name ?? "",
      symbol: pair.baseToken.symbol ?? "",
      description: descriptions.get(mint) ?? "",
      image: pair.info?.imageUrl ?? "",
      marketCapUsd: pair.marketCap ?? pair.fdv ?? 0,
      createdAt: pair.pairCreatedAt ?? 0,
      volume24hUsd: pair.volume?.h24 ?? 0,
      website: pair.info?.websites?.[0]?.url || undefined,
      twitter: social("twitter"),
      telegram: social("telegram"),
    });
  }

  if (tab === "new") coins.sort((a, b) => b.createdAt - a.createdAt);
  else coins.sort((a, b) => b.volume24hUsd - a.volume24hUsd);
  return coins;
}
