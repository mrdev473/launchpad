/**
 * Home feed queries over the `tokens` table (curve coins only; the classic
 * mint registry stays on /launches). Sorting uses the columns the rollup
 * job keeps fresh, so the feed never touches RPC.
 */

import { and, desc, eq, ilike, lt, or, sql, type SQL } from "drizzle-orm";
import { getDb, schema } from "@/lib/db/client";

export type FeedSort = "mcap" | "new" | "volume";
export const FEED_SORTS: FeedSort[] = ["mcap", "new", "volume"];

export interface FeedToken {
  mint: string;
  name: string;
  symbol: string;
  image: string;
  creator: string;
  createdAt: number;
  status: string;
  marketCapUsd: number | null;
  priceUsd: number | null;
  volume24hUsd: number | null;
  trades24h: number | null;
  holders: number | null;
  progressBps: number | null;
  description: string | null;
}

export interface FeedPage {
  tokens: FeedToken[];
  nextCursor: string | null;
  total: number;
}

function sortColumn(sort: FeedSort) {
  if (sort === "new") return schema.tokens.createdAt;
  if (sort === "volume") return schema.tokens.volume24hUsd;
  return schema.tokens.marketCapUsd;
}

/** Cursor = "<sortValue>|<mint>" (base64url) for stable keyset paging. */
export function encodeCursor(value: number, mint: string): string {
  return Buffer.from(`${value}|${mint}`).toString("base64url");
}
export function decodeCursor(c: string | null): { value: number; mint: string } | null {
  if (!c) return null;
  try {
    const [v, mint] = Buffer.from(c, "base64url").toString("utf8").split("|");
    const value = Number(v);
    if (!Number.isFinite(value) || !mint) return null;
    return { value, mint };
  } catch {
    return null;
  }
}

export async function listFeed(p: {
  sort: FeedSort;
  q?: string | null;
  limit: number;
  cursor?: string | null;
  status?: "live" | "graduated" | null;
}): Promise<FeedPage> {
  const db = getDb();
  const col = sortColumn(p.sort);
  const conds: SQL[] = [eq(schema.tokens.kind, "curve"), eq(schema.tokens.flagged, false)];
  if (p.status) conds.push(eq(schema.tokens.status, p.status));
  const q = p.q?.trim();
  if (q) {
    const like = `%${q.replace(/[%_]/g, "\\$&")}%`;
    conds.push(or(ilike(schema.tokens.name, like), ilike(schema.tokens.symbol, like), eq(schema.tokens.mint, q))!);
  }
  const cur = decodeCursor(p.cursor ?? null);
  if (cur) {
    // Keyset: strictly less than the cursor value, ties broken by mint.
    const curValue = p.sort === "new" ? new Date(cur.value) : cur.value;
    conds.push(
      or(
        lt(col, curValue as never),
        and(eq(col, curValue as never), lt(schema.tokens.mint, cur.mint))
      )!
    );
  }
  const where = and(...conds);
  const [rows, [{ total }]] = await Promise.all([
    db
      .select()
      .from(schema.tokens)
      .where(where)
      .orderBy(sql`${col} DESC NULLS LAST`, desc(schema.tokens.mint))
      .limit(p.limit + 1),
    db.select({ total: sql<number>`count(*)::int` }).from(schema.tokens).where(and(...conds.slice(0, cur ? -1 : undefined))),
  ]);
  const page = rows.slice(0, p.limit);
  const last = rows.length > p.limit ? page[page.length - 1] : null;
  const lastValue = last
    ? p.sort === "new"
      ? last.createdAt.getTime()
      : p.sort === "volume"
        ? (last.volume24hUsd ?? 0)
        : (last.marketCapUsd ?? 0)
    : null;
  return {
    tokens: page.map((r) => ({
      mint: r.mint,
      name: r.name,
      symbol: r.symbol,
      image: r.image,
      creator: r.creator,
      createdAt: r.createdAt.getTime(),
      status: r.status ?? "live",
      marketCapUsd: r.marketCapUsd,
      priceUsd: r.priceUsd,
      volume24hUsd: r.volume24hUsd,
      trades24h: r.trades24h,
      holders: r.holders,
      progressBps: r.progressBps,
      description: r.description,
    })),
    nextCursor: last && lastValue !== null ? encodeCursor(lastValue, last.mint) : null,
    total,
  };
}
