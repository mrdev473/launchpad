/**
 * "Current meta" analysis: fetches the most recent pump.fun launches and has
 * a small LLM (via Vercel AI Gateway) cluster them into trending themes.
 * Server-only — consumed by app/api/meta/route.ts.
 */

import { unstable_cache } from "next/cache";
import { generateObject } from "ai";
import { z } from "zod";
import { fetchPumpCoinsFromDex } from "@/lib/dexscreener";

export interface MetaCoin {
  mint: string;
  name: string;
  symbol: string;
  image: string;
  marketCap: number;
}

export interface Meta {
  name: string;
  description: string;
  /** Traction-weighted share of current launch activity, 0-100. */
  strength: number;
  examples: MetaCoin[];
}

export interface MetaResponse {
  metas: Meta[];
  generatedAt: number;
}

interface PumpCoin {
  mint: string;
  name: string;
  symbol: string;
  description: string | null;
  image_uri: string | null;
  usd_market_cap: number;
  reply_count: number;
  is_currently_live: boolean;
  nsfw: boolean;
}

const MAX_COINS = 400;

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
}

async function fetchBonk(sort: "new" | "lastTrade"): Promise<PumpCoin[]> {
  const url =
    `${LAUNCHLAB_API}?sort=${sort}&size=100&includeNsfw=false` +
    `&platformId=${BONK_PLATFORM_ID}`;
  const res = await fetch(url, {
    cache: "no-store",
    headers: { accept: "application/json" },
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`launchlab ${res.status}`);
  const json = (await res.json()) as { data?: { rows?: BonkRow[] } };
  return (json?.data?.rows ?? []).map((r) => ({
    mint: r.mint,
    name: r.name ?? "",
    symbol: r.symbol ?? "",
    description: r.description,
    image_uri: r.imgUrl,
    usd_market_cap: r.marketCap ?? 0,
    reply_count: 0,
    is_currently_live: false,
    nsfw: false,
  }));
}

/**
 * Recent meme-coin activity: trending + new pump.fun coins (via DexScreener —
 * pump.fun's own API blocks server requests) plus new and active bonk.fun
 * coins. Any single source may fail; only all-failed is an error.
 */
async function fetchRecentCoins(): Promise<PumpCoin[]> {
  const pump = async (tab: "trending" | "new"): Promise<PumpCoin[]> =>
    (await fetchPumpCoinsFromDex(tab)).map((c) => ({
      mint: c.mint,
      name: c.name,
      symbol: c.symbol,
      description: c.description,
      image_uri: c.image,
      usd_market_cap: c.marketCapUsd,
      reply_count: 0,
      is_currently_live: false,
      nsfw: false,
    }));
  const settled = await Promise.allSettled([
    pump("trending"),
    pump("new"),
    fetchBonk("lastTrade"),
    fetchBonk("new"),
  ]);
  const pages = settled.flatMap((r) => (r.status === "fulfilled" ? [r.value] : []));
  if (pages.length === 0) throw new Error("all coin sources failed");
  const seen = new Set<string>();
  const coins: PumpCoin[] = [];
  for (const coin of pages.flat()) {
    if (!coin?.mint || coin.nsfw || seen.has(coin.mint)) continue;
    seen.add(coin.mint);
    coins.push(coin);
  }
  return coins.slice(0, MAX_COINS);
}

const analysisSchema = z.object({
  metas: z
    .array(
      z.object({
        name: z.string().max(40),
        description: z.string().max(120),
        strength: z.number().min(0).max(100),
        exampleIndexes: z.array(z.number().int().min(0)).min(2).max(4),
      })
    )
    .min(2)
    .max(5),
});

const SYSTEM_PROMPT = `You are a crypto meme-coin trend analyst. You receive trending and recently launched Solana meme coins (pump.fun and bonk.fun), one per line:
#index | name | symbol | description | market cap | reply count | LIVE flag

Identify the 3-5 dominant "metas" — recurring themes or narratives (e.g. a viral animal, a news event, an AI-agent trend, a celebrity). Weight metas by traction (market cap, reply count, livestreams), not raw counts: a theme with 5 high-cap active coins beats one with 20 dead ones. Ignore generic, no-theme launches. A real meta is many DIFFERENT coins riding the same theme — a batch of identical copies of one coin (shown as copies:N) is a single spam campaign, not a meta, unless the copied coin itself has serious traction.

For each meta return: a short punchy name, a one-line description of the theme, a strength score 0-100 (traction-weighted share of current launch activity), and exampleIndexes — the #indexes of the 2-4 highest-traction coins in that meta. Pick distinct coins: never list several copycats with the same name. Order metas by strength, descending.`;

interface GroupedCoin {
  coin: PumpCoin;
  copies: number;
}

/**
 * Collapse copycat launches (same name+symbol) into one entry, keeping the
 * highest-cap copy. A spam campaign of 50 identical coins then reads as one
 * line with copies:50 instead of drowning out the real themes.
 */
function groupCopycats(coins: PumpCoin[]): GroupedCoin[] {
  const groups = new Map<string, GroupedCoin>();
  for (const coin of coins) {
    const key = `${coin.name}|${coin.symbol}`.toLowerCase();
    const prev = groups.get(key);
    if (!prev) {
      groups.set(key, { coin, copies: 1 });
    } else {
      prev.copies += 1;
      if (coin.usd_market_cap > prev.coin.usd_market_cap) prev.coin = coin;
    }
  }
  return [...groups.values()];
}

function coinLine(group: GroupedCoin, index: number): string {
  const { coin, copies } = group;
  const desc = (coin.description ?? "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 120);
  const mc =
    coin.usd_market_cap >= 1000
      ? `$${(coin.usd_market_cap / 1000).toFixed(1)}k`
      : `$${Math.round(coin.usd_market_cap)}`;
  const live = coin.is_currently_live ? " | LIVE" : "";
  const dupes = copies > 1 ? ` | copies:${copies}` : "";
  return `#${index} | ${coin.name} | ${coin.symbol} | ${desc} | mc:${mc} | replies:${coin.reply_count}${live}${dupes}`;
}

// All free-tier-eligible on the AI Gateway; ~$0.001 per analysis. Tried in
// order — the free tier rate-limits per model, so a fallback rides it out.
const MODELS = [
  "google/gemini-2.5-flash-lite",
  "openai/gpt-5-nano",
  "openai/gpt-4.1-nano",
];

async function analyzeCoins(coins: PumpCoin[]): Promise<Meta[]> {
  const groups = groupCopycats(coins);
  const prompt = groups.map(coinLine).join("\n");
  let object: z.infer<typeof analysisSchema> | null = null;
  let lastError: unknown;
  for (const model of MODELS) {
    try {
      ({ object } = await generateObject({
        model,
        schema: analysisSchema,
        system: SYSTEM_PROMPT,
        prompt,
        temperature: 0.2,
        // On a rate limit, failing over to the next model beats retrying
        // the same one three times.
        maxRetries: 1,
      }));
      break;
    } catch (err) {
      lastError = err;
    }
  }
  if (!object) throw lastError;

  return object.metas
    .map((meta) => {
      // Indexes come from the model — drop anything out of range. Groups
      // are already one-per-identity, so a Map guards double picks only.
      const byIdentity = new Map<string, MetaCoin>();
      for (const i of meta.exampleIndexes) {
        const coin = groups[i]?.coin;
        if (!coin) continue;
        const key = `${coin.name}|${coin.symbol}`.toLowerCase();
        if (!byIdentity.has(key)) {
          byIdentity.set(key, {
            mint: coin.mint,
            name: coin.name,
            symbol: coin.symbol,
            image: coin.image_uri ?? "",
            marketCap: coin.usd_market_cap,
          });
        }
      }
      return {
        name: meta.name,
        description: meta.description,
        strength: Math.round(Math.min(100, Math.max(0, meta.strength))),
        examples: [...byIdentity.values()],
      };
    })
    .filter((meta) => meta.examples.length >= 1)
    .sort((a, b) => b.strength - a.strength);
}

export const getCurrentMeta = unstable_cache(
  async (): Promise<MetaResponse> => {
    // Fail fast when the AI Gateway has no credentials (local dev without a
    // key) instead of burning four pump.fun fetches first.
    if (
      !process.env.AI_GATEWAY_API_KEY &&
      !process.env.VERCEL &&
      !process.env.VERCEL_OIDC_TOKEN
    ) {
      throw new Error("AI Gateway not configured");
    }
    const coins = await fetchRecentCoins();
    const metas = await analyzeCoins(coins);
    return { metas, generatedAt: Date.now() };
  },
  ["current-meta-v5"],
  { revalidate: 300, tags: ["current-meta"] }
);
