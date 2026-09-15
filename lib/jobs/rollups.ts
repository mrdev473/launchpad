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

interface DexPair {
  baseToken: { address: string };
  priceUsd?: string;
  marketCap?: number;
  fdv?: number;
  volume?: { h24?: number; h1?: number };
  txns?: { h24?: { buys?: number; sells?: number }; h1?: { buys?: number; sells?: number } };
  priceChange?: { h24?: number };
  liquidity?: { usd?: number };
}

/** DexScreener market data for graduated coins (their curve state is frozen at graduation). */
async function fetchDexStats(mints: string[]): Promise<Map<string, DexPair>> {
  const out = new Map<string, DexPair>();
  for (let i = 0; i < mints.length; i += 30) {
    const chunk = mints.slice(i, i + 30);
    const res = await fetch(`https://api.dexscreener.com/tokens/v1/solana/${chunk.join(",")}`, { cache: "no-store" }).catch(() => null);
    if (!res?.ok) continue;
    const pairs = (await res.json()) as DexPair[];
    for (const p of pairs) {
      const key = p.baseToken?.address;
      if (!key) continue;
      const prev = out.get(key);
      if (!prev || (p.liquidity?.usd ?? 0) > (prev.liquidity?.usd ?? 0)) out.set(key, p);
    }
  }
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
  const graduatedMints = live.filter((r) => snaps.get(r.poolId!)?.state.status === 2).map((r) => r.mint);
  const dex = graduatedMints.length ? await fetchDexStats(graduatedMints).catch(() => new Map<string, DexPair>()) : new Map<string, DexPair>();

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
      // After graduation the pool on Raydium sets the price; DexScreener tracks it.
      const d = status === "graduated" ? dex.get(r.mint) : undefined;
      const dexStats = d
        ? {
            priceUsd: Number(d.priceUsd ?? 0) || price * quoteUsd,
            marketCapUsd: d.marketCap ?? d.fdv ?? mcapQuote * quoteUsd,
            volume24hUsd: d.volume?.h24 ?? vol.volumeSol * quoteUsd,
            trades24h: (d.txns?.h24?.buys ?? 0) + (d.txns?.h24?.sells ?? 0) || vol.trades,
            volume1hUsd: d.volume?.h1 ?? vol.volume1hSol * quoteUsd,
            trades1h: (d.txns?.h1?.buys ?? 0) + (d.txns?.h1?.sells ?? 0) || vol.trades1h,
            priceChange24hPct: d.priceChange?.h24 ?? t24.changePct,
            liquidityUsd: d.liquidity?.usd ?? null,
          }
        : {};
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
          ...dexStats,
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
