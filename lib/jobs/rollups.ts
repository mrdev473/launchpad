/**
 * Per-minute rollup for curve tokens: on-chain state (price, market cap,
 * progress, graduation), 24h volume from Raydium's history API, and holder
 * count every few runs. Keeps the home feed sortable without an indexer.
 */

import { PublicKey } from "@solana/web3.js";
import { and, eq, ne } from "drizzle-orm";
import { LaunchLabProvider } from "@/lib/curve/launchlab";
import { marketCapQuote, progressBps, spotPrice, uiAmount } from "@/lib/curve/math";
import { LAUNCHLAB_PLATFORM_ID } from "@/lib/curve/params";
import { getDb, schema } from "@/lib/db/client";
import type { Network } from "@/lib/network";
import { serverConnection } from "@/lib/server-rpc";
import { fetch24hVolumeSol, fetchCandles, fetchSolPriceUsd, trailing24h } from "@/lib/token-data";
import { quoteOrUnknown, SOL_MINT } from "@/lib/quotes/list";
import { fetchQuotePricesUsd } from "@/lib/quotes/price";

const NETWORK: Network = process.env.NEXT_PUBLIC_NETWORK === "devnet" ? "devnet" : "mainnet-beta";

export interface RollupStats {
  scanned: number;
  updated: number;
  graduated: number;
  errors: number;
  solUsd: number;
  ms: number;
}

/** Run with limited concurrency. */
async function mapLimit<T, R>(items: T[], limit: number, fn: (t: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let i = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (i < items.length) {
        const idx = i++;
        out[idx] = await fn(items[idx]);
      }
    })
  );
  return out;
}

export async function rollupCurveTokens(opts: { withHolders?: boolean } = {}): Promise<RollupStats> {
  const started = Date.now();
  const db = getDb();
  const solUsd = await fetchSolPriceUsd();
  const rows = await db
    .select({ mint: schema.tokens.mint, poolId: schema.tokens.poolId, status: schema.tokens.status, decimals: schema.tokens.decimals })
    .from(schema.tokens)
    .where(and(eq(schema.tokens.kind, "curve"), eq(schema.tokens.chain, "solana"), ne(schema.tokens.status, "delisted")));
  const live = rows.filter((r) => r.poolId);
  if (!live.length) return { scanned: 0, updated: 0, graduated: 0, errors: 0, solUsd, ms: Date.now() - started };

  const connection = serverConnection(NETWORK);
  const provider = new LaunchLabProvider(NETWORK, LAUNCHLAB_PLATFORM_ID || "11111111111111111111111111111111");
  const snaps = await provider.readPools(connection, live.map((r) => new PublicKey(r.poolId!)));

  // One USD price per quote asset in use (SOL comes from the SOL feed above).
  const quoteMints = [...new Set([...snaps.values()].map((s) => s.quoteMint))].filter((m) => m !== SOL_MINT);
  const quotePrices = quoteMints.length ? await fetchQuotePricesUsd(quoteMints).catch(() => ({}) as Record<string, number>) : {};
  const usdOf = (quoteMint: string) => (quoteMint === SOL_MINT ? solUsd : quotePrices[quoteMint] ?? 0);

  let updated = 0;
  let graduated = 0;
  let errors = 0;
  await mapLimit(live, 4, async (r) => {
    const snap = snaps.get(r.poolId!);
    if (!snap) return;
    try {
      const s = snap.state;
      const price = spotPrice(s);
      const mcapQuote = marketCapQuote(s);
      const quoteUsd = usdOf(snap.quoteMint);
      const quote = quoteOrUnknown(snap.quoteMint, s.decimalsB);
      const status = s.status === 0 ? "live" : s.status === 1 ? "migrating" : "graduated";
      const [vol, candles] = await Promise.all([
        fetch24hVolumeSol(r.poolId!).catch(() => ({ volumeSol: 0, trades: 0, volume1hSol: 0, trades1h: 0 })),
        fetchCandles(r.poolId!, "15m", 120).catch(() => []),
      ]);
      const t24 = trailing24h(candles);
      let holders: number | undefined;
      if (opts.withHolders) {
        const largest = await connection.getTokenLargestAccounts(new PublicKey(r.mint)).catch(() => null);
        if (largest) holders = largest.value.filter((a) => a.address.toBase58() !== snap.vaultA && Number(a.amount) > 0).length;
      }
      if (status === "graduated" && r.status !== "graduated") graduated++;
      await db
        .update(schema.tokens)
        .set({
          status,
          virtualA: s.virtualA.toString(),
          virtualB: s.virtualB.toString(),
          realA: s.realA.toString(),
          realB: s.realB.toString(),
          priceQuote: price,
          priceUsd: price * quoteUsd,
          marketCapUsd: mcapQuote * quoteUsd,
          raisedQuote: uiAmount(s.realB, s.decimalsB),
          progressBps: progressBps(s),
          volume24hUsd: vol.volumeSol * quoteUsd,
          trades24h: vol.trades,
          volume1hUsd: vol.volume1hSol * quoteUsd,
          quoteMint: snap.quoteMint,
          quoteDecimals: s.decimalsB,
          quoteSymbol: quote.symbol,
          trades1h: vol.trades1h,
          priceChange24hPct: t24.changePct,
          sparkline: JSON.stringify(t24.sparkline),
          ...(holders !== undefined ? { holders } : {}),
          ...(status === "graduated" && r.status !== "graduated" ? { graduatedAt: new Date() } : {}),
        })
        .where(eq(schema.tokens.mint, r.mint));
      updated++;
    } catch (e) {
      errors++;
      console.error("rollup failed for", r.mint, e);
    }
  });

  return { scanned: live.length, updated, graduated, errors, solUsd, ms: Date.now() - started };
}
