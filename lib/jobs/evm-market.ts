/**
 * Market data for Robinhood coins (every 2 minutes): DexScreener's best pair
 * per token → price, market cap, liquidity, 24h volume/trades, 24h change.
 * Public API, ~300 req/min; we do at most 40 tokens a run, oldest-refresh first.
 */

import { randomUUID } from "crypto";
import { and, asc, eq } from "drizzle-orm";
import { sql } from "drizzle-orm";
import { getDb, schema } from "@/lib/db/client";
import { robinhood } from "@/lib/evm/chain";

const MAX_PER_RUN = 40;
const SPACING_MS = 220;

interface DexPair {
  pairAddress: string;
  priceUsd?: string;
  fdv?: number;
  marketCap?: number;
  liquidity?: { usd?: number };
  volume?: { h24?: number; h1?: number };
  txns?: { h24?: { buys?: number; sells?: number }; h1?: { buys?: number; sells?: number } };
  priceChange?: { h24?: number };
}

const num = (v: unknown): number | null => {
  const n = typeof v === "string" ? Number(v) : typeof v === "number" ? v : NaN;
  return Number.isFinite(n) ? n : null;
};

export async function fetchDexScreener(token: string): Promise<DexPair | null> {
  const res = await fetch(`https://api.dexscreener.com/token-pairs/v1/${robinhood.dexscreenerSlug}/${token}`, { headers: { accept: "application/json" }, cache: "no-store", signal: AbortSignal.timeout(8_000) });
  if (res.status === 429) throw new Error("dexscreener rate limited");
  if (!res.ok) throw new Error(`dexscreener ${res.status}`);
  const pairs = (await res.json()) as DexPair[];
  if (!Array.isArray(pairs) || !pairs.length) return null;
  return [...pairs].sort((a, b) => (b.liquidity?.usd ?? 0) - (a.liquidity?.usd ?? 0))[0];
}

export interface EvmMarketStats {
  scanned: number;
  updated: number;
  noPair: number;
  errors: number;
  ms: number;
}

export async function refreshEvmMarket(): Promise<EvmMarketStats> {
  const started = Date.now();
  const db = getDb();
  const runId = randomUUID();
  await db.insert(schema.jobRuns).values({ id: runId, job: "evm-market" });
  const stats: EvmMarketStats = { scanned: 0, updated: 0, noPair: 0, errors: 0, ms: 0 };
  try {
    const rows = await db
      .select({ mint: schema.tokens.mint })
      .from(schema.tokens)
      .where(and(eq(schema.tokens.chain, "robinhood"), eq(schema.tokens.kind, "curve")))
      .orderBy(sql`${schema.tokens.lastTradeAt} ASC NULLS FIRST`, asc(schema.tokens.createdAt))
      .limit(MAX_PER_RUN);
    for (const r of rows) {
      stats.scanned++;
      try {
        const p = await fetchDexScreener(r.mint);
        const now = new Date();
        if (!p) {
          stats.noPair++;
          await db.update(schema.tokens).set({ lastTradeAt: now }).where(eq(schema.tokens.mint, r.mint));
        } else {
          const t24 = (p.txns?.h24?.buys ?? 0) + (p.txns?.h24?.sells ?? 0);
          const t1 = (p.txns?.h1?.buys ?? 0) + (p.txns?.h1?.sells ?? 0);
          await db
            .update(schema.tokens)
            .set({
              priceUsd: num(p.priceUsd),
              marketCapUsd: num(p.marketCap) ?? num(p.fdv),
              liquidityUsd: num(p.liquidity?.usd),
              volume24hUsd: num(p.volume?.h24) ?? 0,
              trades24h: t24,
              volume1hUsd: num(p.volume?.h1) ?? 0,
              trades1h: t1,
              priceChange24hPct: num(p.priceChange?.h24),
              pairAddress: p.pairAddress ?? null,
              // Reused as "last refreshed" for the round-robin order.
              lastTradeAt: now,
            })
            .where(eq(schema.tokens.mint, r.mint));
          stats.updated++;
        }
      } catch (e) {
        stats.errors++;
        if (/rate limited/.test(String(e))) break;
      }
      await new Promise((res) => setTimeout(res, SPACING_MS));
    }
    stats.ms = Date.now() - started;
    await db.update(schema.jobRuns).set({ finishedAt: new Date(), ok: true, stats: JSON.stringify(stats) }).where(eq(schema.jobRuns.id, runId));
    return stats;
  } catch (e) {
    await db.update(schema.jobRuns).set({ finishedAt: new Date(), ok: false, error: String(e instanceof Error ? e.message : e).slice(0, 500) }).where(eq(schema.jobRuns.id, runId));
    throw e;
  }
}
