/**
 * Launch registry — every token created through CoinFast, in Postgres
 * (the `tokens` table). The public API of this module is deliberately the
 * same shape it had when the registry was one JSON document in Vercel Blob,
 * so routes and components did not have to change in the migration.
 */

import { and, count, desc, eq } from "drizzle-orm";
import { PublicKey } from "@solana/web3.js";
import {
  TOKEN_2022_PROGRAM_ID,
  getMint,
  getTokenMetadata,
} from "@solana/spl-token";
import { type Network } from "@/lib/network";
import { serverConnection } from "@/lib/server-rpc";
import { getDb, schema } from "@/lib/db/client";

export interface Launch {
  mint: string;
  creator: string;
  name: string;
  symbol: string;
  image: string;
  network: Network;
  /** Epoch ms. */
  createdAt: number;
  /** Details recorded since the coin-page feature shipped; older rows lack
   *  them and are backfilled on-chain by {@link enrichLaunch}. */
  description?: string;
  supply?: string;
  decimals?: number;
  website?: string;
  twitter?: string;
  telegram?: string;
  /** "mint" (simple mint tool) or "curve" (bonding-curve launch). */
  kind?: "mint" | "curve";
  poolId?: string;
  /** Curve rows: what the coin trades against (missing = SOL). */
  quoteMint?: string;
  quoteSymbol?: string;
  quoteDecimals?: number;
  /** Curve rows: "live" | "migrating" | "graduated" | "delisted". */
  status?: string;
  progressBps?: number;
  priceQuote?: number;
  /** Raydium CPMM pool after graduation. */
  dexPoolId?: string;
  /** "solana" | "robinhood" (missing = solana). */
  chain?: "solana" | "robinhood";
  createTxHash?: string;
  positionTokenId?: string;
  lockedUntil?: number;
  lpFee?: number;
  pairAddress?: string;
  liquidityUsd?: number;
  priceUsd?: number;
  marketCapUsd?: number;
  volume24hUsd?: number;
  trades24h?: number;
  priceChange24hPct?: number;
}

/** Largest page the site-wide feed will serve in one request. */
export const MAX_STORED = 1000;
export const PER_CREATOR = 20;

type TokenRow = typeof schema.tokens.$inferSelect;

function toLaunch(row: TokenRow): Launch {
  return {
    mint: row.mint,
    creator: row.creator,
    name: row.name,
    symbol: row.symbol,
    image: row.image,
    network: row.network as Network,
    createdAt: row.createdAt.getTime(),
    description: row.description ?? undefined,
    supply: row.supply ?? undefined,
    decimals: row.decimals ?? undefined,
    website: row.website ?? undefined,
    twitter: row.twitter ?? undefined,
    telegram: row.telegram ?? undefined,
    kind: row.kind === "curve" ? "curve" : "mint",
    poolId: row.poolId ?? undefined,
    quoteMint: row.quoteMint ?? undefined,
    quoteSymbol: row.quoteSymbol ?? undefined,
    quoteDecimals: row.quoteDecimals ?? undefined,
    status: row.status ?? undefined,
    progressBps: row.progressBps ?? undefined,
    priceQuote: row.priceQuote ?? undefined,
    dexPoolId: row.dexPoolId ?? undefined,
    chain: row.chain === "robinhood" ? "robinhood" : "solana",
    createTxHash: row.createTxHash ?? undefined,
    positionTokenId: row.positionTokenId ?? undefined,
    lockedUntil: row.lockedUntil?.getTime(),
    lpFee: row.lpFee ?? undefined,
    pairAddress: row.pairAddress ?? undefined,
    liquidityUsd: row.liquidityUsd ?? undefined,
    priceUsd: row.priceUsd ?? undefined,
    marketCapUsd: row.marketCapUsd ?? undefined,
    volume24hUsd: row.volume24hUsd ?? undefined,
    trades24h: row.trades24h ?? undefined,
    priceChange24hPct: row.priceChange24hPct ?? undefined,
  };
}

function networkFilter(network?: Network | null) {
  return network ? eq(schema.tokens.network, network) : undefined;
}

/** Newest first, capped at MAX_STORED — the shape the old JSON file had. */
export async function readLaunches(network?: Network | null): Promise<Launch[]> {
  const rows = await getDb()
    .select()
    .from(schema.tokens)
    .where(networkFilter(network))
    .orderBy(desc(schema.tokens.createdAt))
    .limit(MAX_STORED);
  return rows.map(toLaunch);
}

/** One page of the site-wide feed plus the total for pagination. */
export async function listLaunches(p: {
  network?: Network | null;
  limit: number;
  offset: number;
}): Promise<{ launches: Launch[]; total: number }> {
  const db = getDb();
  const where = networkFilter(p.network);
  const [rows, [{ total }]] = await Promise.all([
    db
      .select()
      .from(schema.tokens)
      .where(where)
      .orderBy(desc(schema.tokens.createdAt))
      .limit(p.limit)
      .offset(p.offset),
    db.select({ total: count() }).from(schema.tokens).where(where),
  ]);
  return { launches: rows.map(toLaunch), total };
}

export async function getLaunchesByCreator(
  creator: string,
  network?: Network | null
): Promise<Launch[]> {
  const rows = await getDb()
    .select()
    .from(schema.tokens)
    .where(and(eq(schema.tokens.creator, creator), networkFilter(network)))
    .orderBy(desc(schema.tokens.createdAt))
    .limit(PER_CREATOR);
  return rows.map(toLaunch);
}

export async function getLaunch(mint: string): Promise<Launch | null> {
  const [row] = await getDb()
    .select()
    .from(schema.tokens)
    .where(eq(schema.tokens.mint, mint))
    .limit(1);
  return row ? toLaunch(row) : null;
}

export async function getRecentLaunches(
  limit: number,
  network?: Network
): Promise<Launch[]> {
  const rows = await getDb()
    .select()
    .from(schema.tokens)
    .where(networkFilter(network))
    .orderBy(desc(schema.tokens.createdAt))
    .limit(limit);
  return rows.map(toLaunch);
}

/** Records a launch. A mint that is already registered is left untouched. */
export async function insertLaunch(launch: Launch): Promise<void> {
  await getDb()
    .insert(schema.tokens)
    .values({
      mint: launch.mint,
      kind: "mint",
      network: launch.network,
      creator: launch.creator,
      name: launch.name,
      symbol: launch.symbol,
      image: launch.image,
      description: launch.description ?? null,
      supply: launch.supply ?? null,
      decimals: launch.decimals ?? null,
      website: launch.website ?? null,
      twitter: launch.twitter ?? null,
      telegram: launch.telegram ?? null,
      createdAt: new Date(launch.createdAt),
    })
    .onConflictDoNothing({ target: schema.tokens.mint });
}

/**
 * Backfill details missing from rows written before they were recorded, by
 * reading the mint's on-chain Token-2022 metadata (description and socials
 * live in additionalMetadata). Best-effort: returns the launch unchanged on
 * any RPC failure.
 */
export async function enrichLaunch(launch: Launch): Promise<Launch> {
  if (launch.description !== undefined && launch.supply !== undefined) {
    return launch;
  }
  try {
    const connection = serverConnection(launch.network);
    const mintKey = new PublicKey(launch.mint);
    const [mintInfo, meta] = await Promise.all([
      getMint(connection, mintKey, "confirmed", TOKEN_2022_PROGRAM_ID),
      getTokenMetadata(connection, mintKey, "confirmed", TOKEN_2022_PROGRAM_ID),
    ]);
    const extra = new Map(meta?.additionalMetadata ?? []);
    return {
      ...launch,
      description: launch.description ?? extra.get("description") ?? "",
      supply:
        launch.supply ??
        (mintInfo.supply / 10n ** BigInt(mintInfo.decimals)).toString(),
      decimals: launch.decimals ?? mintInfo.decimals,
      website: launch.website ?? extra.get("website"),
      twitter: launch.twitter ?? extra.get("twitter"),
      telegram: launch.telegram ?? extra.get("telegram"),
    };
  } catch {
    return launch;
  }
}
