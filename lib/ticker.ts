/**
 * Live ticker events for the hero: recent launches (our DB) merged with
 * recent trades on the busiest curves (Raydium history API). Cached 15 s.
 */

import { unstable_cache } from "next/cache";
import { desc, eq, and } from "drizzle-orm";
import { getDb, schema } from "@/lib/db/client";
import { getTrades } from "@/lib/token-data";

export interface TickerEvent {
  kind: "launch" | "buy" | "sell" | "graduated";
  mint: string;
  symbol: string;
  image: string;
  /** SOL amount for trades. */
  amountSol?: number;
  /** Unix ms. */
  at: number;
}

export const getTickerEvents = unstable_cache(
  async (): Promise<TickerEvent[]> => {
    const db = getDb();
    const coins = await db
      .select({ mint: schema.tokens.mint, symbol: schema.tokens.symbol, image: schema.tokens.image, poolId: schema.tokens.poolId, createdAt: schema.tokens.createdAt, status: schema.tokens.status, graduatedAt: schema.tokens.graduatedAt, vol: schema.tokens.volume24hUsd })
      .from(schema.tokens)
      .where(and(eq(schema.tokens.kind, "curve"), eq(schema.tokens.flagged, false)))
      .orderBy(desc(schema.tokens.volume24hUsd))
      .limit(6);
    const events: TickerEvent[] = [];
    for (const c of coins) {
      events.push({ kind: "launch", mint: c.mint, symbol: c.symbol, image: c.image, at: c.createdAt.getTime() });
      if (c.status === "graduated" && c.graduatedAt) events.push({ kind: "graduated", mint: c.mint, symbol: c.symbol, image: c.image, at: c.graduatedAt.getTime() });
    }
    const tradeLists = await Promise.all(
      coins.filter((c) => c.poolId).slice(0, 4).map((c) => getTrades(c.poolId!, 8).then((t) => ({ c, t })).catch(() => ({ c, t: [] })))
    );
    for (const { c, t } of tradeLists) {
      for (const tr of t) events.push({ kind: tr.side, mint: c.mint, symbol: c.symbol, image: c.image, amountSol: Number(tr.amountB) || 0, at: tr.blockTime * 1000 });
    }
    return events.sort((a, b) => b.at - a.at).slice(0, 24);
  },
  ["ticker-events"],
  { revalidate: 15 }
);
