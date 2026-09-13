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
  priceChange24hPct: number | null;
  sparkline: number[];
}

export interface FeedPage {
  tokens: FeedToken[];
  nextCursor: string | null;
  total: number;
}

function parseSparkline(s: string | null): number[] {
  if (!s) return [];
  try {
    const arr = JSON.parse(s);
    return Array.isArray(arr) ? arr.filter((n) => typeof n === "number" && Number.isFinite(n)) : [];
  } catch {
    return [];
  }
}

/** Totals for the home hero strip. */
export async function platformTotals(): Promise<{ coins: number; graduated: number; volume24hUsd: number; creatorEarningsSol: number }> {
  const db = getDb();
  const [[t], [f]] = await Promise.all([
    db
      .select({
        coins: sql<number>`count(*)::int`,
        graduated: sql<number>`count(*) filter (where ${schema.tokens.status} = 'graduated')::int`,
        vol: sql<number>`coalesce(sum(${schema.tokens.volume24hUsd}), 0)`,
      })
      .from(schema.tokens)
      .where(and(eq(schema.tokens.kind, "curve"), eq(schema.tokens.flagged, false))),
    db.select({ lamports: sql<string>`coalesce(sum(${schema.feeClaims.amount}), 0)::text` }).from(schema.feeClaims),
  ]);
  // Creators earn half of what the platform earns (0.25% vs 0.50%).
  return { coins: t.coins, graduated: t.graduated, volume24hUsd: Number(t.vol), creatorEarningsSol: (Number(f.lamports) / 1e9) * 0.5 };
}

/** Coins for the hero launch rail: live coins by progress, plus recent graduates. */
export async function railCoins(): Promise<{ live: FeedToken[]; graduated: FeedToken[] }> {
  const db = getDb();
  const base = and(eq(schema.tokens.kind, "curve"), eq(schema.tokens.flagged, false));
  const [live, graduated] = await Promise.all([
    db.select().from(schema.tokens).where(and(base, eq(schema.tokens.status, "live"))).orderBy(sql`${schema.tokens.progressBps} DESC NULLS LAST`, desc(schema.tokens.volume24hUsd)).limit(14),
    db.select().from(schema.tokens).where(and(base, eq(schema.tokens.status, "graduated"))).orderBy(sql`${schema.tokens.graduatedAt} DESC NULLS LAST`).limit(4),
  ]);
  const map = (rows: typeof live): FeedToken[] =>
    rows.map((r) => ({
      mint: r.mint, name: r.name, symbol: r.symbol, image: r.image, creator: r.creator, createdAt: r.createdAt.getTime(),
      status: r.status ?? "live", marketCapUsd: r.marketCapUsd, priceUsd: r.priceUsd, volume24hUsd: r.volume24hUsd, trades24h: r.trades24h,
      holders: r.holders, progressBps: r.progressBps, description: r.description, priceChange24hPct: r.priceChange24hPct, sparkline: parseSparkline(r.sparkline),
    }));
  return { live: map(live), graduated: map(graduated) };
}

/** Featured coin for the hero: highest 24h volume, else newest. */
export async function featuredToken(): Promise<FeedToken | null> {
  const byVol = await listFeed({ sort: "volume", limit: 1 });
  if (byVol.tokens[0] && (byVol.tokens[0].volume24hUsd ?? 0) > 0) return byVol.tokens[0];
  const byNew = await listFeed({ sort: "new", limit: 1 });
  return byNew.tokens[0] ?? null;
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
      priceChange24hPct: r.priceChange24hPct,
      sparkline: parseSparkline(r.sparkline),
    })),
    nextCursor: last && lastValue !== null ? encodeCursor(lastValue, last.mint) : null,
    total,
  };
}
