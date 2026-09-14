/**
 * One-off: copy the Robinhood launcher's existing coins into our `tokens`
 * table and seed the indexer cursor from its last indexed block, so the new
 * indexer continues where the old one stopped instead of backfilling.
 *
 *   ROBIN_DATABASE_URL=… DATABASE_URL=<ours> npx tsx scripts/import-robin.ts
 *
 * Read-only against the Robinhood database. Idempotent (upserts by address).
 */

import { Client } from "pg";
import { eq } from "drizzle-orm";
import { getDb, schema } from "../lib/db/client";

const CHAIN_ID = 4663;

interface RobinToken {
  address: string;
  creator: string;
  name: string;
  symbol: string;
  description: string;
  imageUrl: string | null;
  logoUri: string | null;
  website: string | null;
  twitter: string | null;
  telegram: string | null;
  totalSupply: string;
  decimals: number;
  createTxHash: string | null;
  createdBlock: string | null;
  createdAt: Date;
  hidden: boolean;
  poolId: string | null;
  fee: number | null;
  positionTokenId: string | null;
  lockContract: string | null;
  lockedUntil: Date | null;
  priceUsd: string | null;
  marketCapUsd: string | null;
  liquidityUsd: string | null;
  volume24hUsd: string | null;
  txns24h: number | null;
  priceChange24hPct: string | null;
  pairAddress: string | null;
}

function ipfsToHttp(uri: string | null): string | null {
  if (!uri) return null;
  return uri.startsWith("ipfs://") ? `https://ipfs.coinblast.fun/ipfs/${uri.slice(7)}` : uri;
}

async function main() {
  const src = process.env.ROBIN_DATABASE_URL;
  if (!src) throw new Error("ROBIN_DATABASE_URL required");
  const robin = new Client({ connectionString: src });
  await robin.connect();
  const { rows } = await robin.query<RobinToken>(`
    select t.address, t.creator, t.name, t.symbol, t.description, t."imageUrl", t."logoUri", t.website, t.twitter, t.telegram,
           t."totalSupply"::text as "totalSupply", t.decimals, t."createTxHash", t."createdBlock"::text as "createdBlock", t."createdAt", t.hidden,
           p."poolId", p.fee, pos."positionTokenId"::text as "positionTokenId", pos."lockContract", pos."lockedUntil",
           m."priceUsd"::text as "priceUsd", m."marketCapUsd"::text as "marketCapUsd", m."liquidityUsd"::text as "liquidityUsd",
           m."volume24hUsd"::text as "volume24hUsd", m."txns24h", m."priceChange24hPct"::text as "priceChange24hPct", m."pairAddress"
    from "Token" t
    left join lateral (select * from "LiquidityPool" lp where lp."tokenId" = t.id order by lp."createdAt" asc limit 1) p on true
    left join lateral (select * from "LiquidityPosition" lp2 where lp2."poolRowId" = p.id order by lp2."createdAt" asc limit 1) pos on true
    left join lateral (select * from "MarketSnapshot" ms where ms."tokenId" = t.id order by ms."fetchedAt" desc limit 1) m on true
    where t."chainId" = $1
    order by t."createdAt" asc`, [CHAIN_ID]);
  const cursor = await robin.query<{ b: string; h: string | null }>(`select "lastIndexedBlock"::text as b, "lastIndexedHash" as h from "Chain" where id = $1`, [CHAIN_ID]);
  await robin.end();

  const db = getDb();
  let inserted = 0;
  let updated = 0;
  for (const t of rows) {
    const mint = t.address.toLowerCase();
    const num = (v: string | null) => (v === null ? null : Number(v));
    const values = {
      chain: "robinhood",
      chainId: CHAIN_ID,
      kind: "curve",
      provider: "uniswap-v4",
      network: "mainnet-beta",
      status: "live",
      creator: t.creator.toLowerCase(),
      name: t.name,
      symbol: t.symbol,
      image: t.imageUrl ?? ipfsToHttp(t.logoUri) ?? "",
      description: t.description || null,
      website: t.website,
      twitter: t.twitter,
      telegram: t.telegram,
      supply: (BigInt(t.totalSupply) / 10n ** BigInt(t.decimals)).toString(),
      decimals: t.decimals,
      createdAt: t.createdAt,
      poolId: t.poolId,
      dexPoolId: t.poolId,
      quoteMint: "ETH",
      createTxHash: t.createTxHash,
      createdBlock: t.createdBlock ? BigInt(t.createdBlock) : null,
      positionTokenId: t.positionTokenId,
      lockContract: t.lockContract,
      lockedUntil: t.lockedUntil,
      lpFee: t.fee,
      flagged: t.hidden,
      priceUsd: num(t.priceUsd),
      marketCapUsd: num(t.marketCapUsd),
      liquidityUsd: num(t.liquidityUsd),
      volume24hUsd: num(t.volume24hUsd) ?? 0,
      trades24h: t.txns24h ?? 0,
      priceChange24hPct: num(t.priceChange24hPct),
      pairAddress: t.pairAddress,
      onchainCreator: t.creator.toLowerCase(),
    };
    const [existing] = await db.select({ mint: schema.tokens.mint }).from(schema.tokens).where(eq(schema.tokens.mint, mint)).limit(1);
    if (existing) {
      await db.update(schema.tokens).set(values).where(eq(schema.tokens.mint, mint));
      updated++;
    } else {
      await db.insert(schema.tokens).values({ mint, ...values });
      inserted++;
    }
  }
  const c = cursor.rows[0];
  if (c?.b) {
    for (const [key, value] of [[`evm:${CHAIN_ID}:lastBlock`, c.b], [`evm:${CHAIN_ID}:lastHash`, c.h ?? ""]] as const) {
      await db.insert(schema.jobState).values({ key, value }).onConflictDoUpdate({ target: schema.jobState.key, set: { value, updatedAt: new Date() } });
    }
  }
  console.log(`imported ${rows.length} Robinhood coins (${inserted} new, ${updated} updated); cursor ${c?.b ?? "none"}`);
  process.exit(0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
