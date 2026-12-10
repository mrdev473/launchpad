/**
 * Trending / new meme coins from pump.fun and bonk.fun for the Copy Coins
 * page. Server-only — consumed by app/api/copy-coins/route.ts.
 */

import { unstable_cache } from "next/cache";
import { fetchPumpCoinsFromDex } from "@/lib/dexscreener";

export type CopyPlatform = "pump" | "bonk";
export type CopyTab = "trending" | "new";

export interface CopyCoin {
  platform: CopyPlatform;
  mint: string;
  name: string;
  symbol: string;
  description: string;
  image: string;
  marketCapUsd: number;
  volume24hUsd?: number;
  createdAt: number;
  lastTradeAt: number;
  replyCount: number;
  website?: string;
  twitter?: string;
  telegram?: string;
}

export interface CopyCoinsResponse {
  coins: CopyCoin[];
  updatedAt: number;
}

/** Trending hides zero-traction spam; the New tab shows everything. */
const TRENDING_MIN_MC = 10_000;
const MAX_COINS = 48;

const FETCH_HEADERS = {
  accept: "application/json",
  "user-agent":
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36",
};

async function fetchPump(tab: CopyTab): Promise<CopyCoin[]> {
  const coins = await fetchPumpCoinsFromDex(tab);
  return coins.map((c) => ({
    platform: "pump" as const,
    mint: c.mint,
    name: c.name,
    symbol: c.symbol,
    description: c.description,
    image: c.image,
    marketCapUsd: c.marketCapUsd,
    volume24hUsd: c.volume24hUsd,
    createdAt: c.createdAt,
    lastTradeAt: 0,
    replyCount: 0,
    website: c.website,
    twitter: c.twitter,
    telegram: c.telegram,
  }));
}

const LAUNCHLAB_API = "https://launch-mint-v1.raydium.io/get/list";
/** bonk.fun's platform id on Raydium LaunchLab. */
const BONK_PLATFORM_ID = "FfYek5vEz23cMkWsdJwG2oa6EphsvXSHrGpdALN4g6W1";

interface BonkRow {
  mint: string;
  name: string;
  symbol: string;
  description: string | null;
  imgUrl: string | null;
  marketCap: number;
  createAt: number;
  website: string | null;
  twitter: string | null;
  telegram: string | null;
}

async function fetchBonk(tab: CopyTab): Promise<CopyCoin[]> {
  // NOTE: sort=marketCap returns manipulated junk (fake multi-billion "test"
  // tokens) — only lastTrade/new give sane data.
  const sort = tab === "trending" ? "lastTrade" : "new";
  const url =
    `${LAUNCHLAB_API}?sort=${sort}&size=100&includeNsfw=false` +
    `&platformId=${BONK_PLATFORM_ID}`;
  const res = await fetch(url, {
    cache: "no-store",
    headers: FETCH_HEADERS,
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`launchlab ${res.status}`);
  const json = (await res.json()) as {
    success?: boolean;
    data?: { rows?: BonkRow[] };
  };
  const rows = json?.data?.rows;
  if (!json?.success || !Array.isArray(rows))
    throw new Error("launchlab bad payload");
  const seen = new Set<string>();
  const coins: CopyCoin[] = [];
  for (const row of rows) {
    if (!row?.mint || seen.has(row.mint)) continue;
    seen.add(row.mint);
    coins.push({
      platform: "bonk",
      mint: row.mint,
      name: row.name ?? "",
      symbol: row.symbol ?? "",
      description: row.description ?? "",
      image: row.imgUrl ?? "",
      marketCapUsd: row.marketCap ?? 0,
      createdAt: row.createAt ?? 0,
      lastTradeAt: 0,
      replyCount: 0,
      website: row.website || undefined,
      twitter: row.twitter || undefined,
      telegram: row.telegram || undefined,
    });
  }
  return coins;
}

export const getCopyCoins = unstable_cache(
  async (platform: CopyPlatform, tab: CopyTab): Promise<CopyCoinsResponse> => {
    let coins =
      platform === "pump" ? await fetchPump(tab) : await fetchBonk(tab);
    if (tab === "trending") {
      coins = coins.filter((c) => c.marketCapUsd >= TRENDING_MIN_MC);
    }
    return { coins: coins.slice(0, MAX_COINS), updatedAt: Date.now() };
  },
  ["copy-coins-v2"],
  { revalidate: 30, tags: ["copy-coins"] }
);
