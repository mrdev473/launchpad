/**
 * Server-side data for curve token pages. Until our own indexer lands
 * (PLAN P1-T9/10) this reads on-chain state via RPC and candles/trades from
 * Raydium's free LaunchLab history API, with short caches so a busy page
 * does not hammer either.
 */

import { unstable_cache } from "next/cache";
import { PublicKey } from "@solana/web3.js";
import { LaunchLabProvider } from "@/lib/curve/launchlab";
import {
  graduationPrice,
  marketCapQuote,
  progressBps,
  poolStateToJson,
  spotPrice,
  uiAmount,
  type CurvePoolStateJson,
} from "@/lib/curve/math";
import { LAUNCHLAB_PLATFORM_ID } from "@/lib/curve/params";
import { quoteOrUnknown, SOL_MINT } from "@/lib/quotes/list";
import { getQuotePriceUsd } from "@/lib/quotes/price";
import type { Network } from "@/lib/network";
import { serverConnection } from "@/lib/server-rpc";

const WSOL = "So11111111111111111111111111111111111111112";
const RAYDIUM_HISTORY = "https://launch-history-v1.raydium.io";

export type Timeframe = "1s" | "1m" | "5m" | "15m";
export const TIMEFRAME_SECONDS: Record<Timeframe, number> = { "1s": 1, "1m": 60, "5m": 300, "15m": 900 };

/** From ascending candles: % change vs ~24 h ago and ≤ 48 sampled closes. */
export function trailing24h(candles: Candle[], nowSec = Math.floor(Date.now() / 1000)): { changePct: number | null; sparkline: number[] } {
  const cutoff = nowSec - 86_400;
  const recent = candles.filter((c) => c.time >= cutoff);
  if (recent.length === 0) return { changePct: null, sparkline: [] };
  // Reference = last close before the window, else the first close inside it.
  const before = candles.filter((c) => c.time < cutoff);
  const ref = before.length ? before[before.length - 1].close : recent[0].open;
  const last = recent[recent.length - 1].close;
  const changePct = ref > 0 ? ((last - ref) / ref) * 100 : null;
  const step = Math.max(1, Math.ceil(recent.length / 47)); // + the last close ≤ 48
  const sparkline = recent.filter((_, i) => i % step === 0 || i === recent.length - 1).map((c) => c.close);
  return { changePct, sparkline };
}
export const TIMEFRAMES: Timeframe[] = ["1s", "1m", "5m", "15m"];

export interface Candle {
  /** Unix seconds (bucket start). */
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  /** Quote volume in the bucket (only known for candles built from live trades). */
  volume?: number;
}

/** Candles from trades (ascending). Price per trade = quote paid ÷ tokens moved. */
export function candlesFromTrades(trades: TradeRow[], bucketSec: number): Candle[] {
  const asc = [...trades].filter((t) => t.amountA > 0 && t.amountB > 0).sort((a, b) => a.blockTime - b.blockTime || (a.txid < b.txid ? -1 : 1));
  const out: Candle[] = [];
  for (const t of asc) {
    const price = t.amountB / t.amountA;
    const time = Math.floor(t.blockTime / bucketSec) * bucketSec;
    const last = out[out.length - 1];
    if (last && last.time === time) {
      last.high = Math.max(last.high, price);
      last.low = Math.min(last.low, price);
      last.close = price;
      last.volume = (last.volume ?? 0) + t.amountB;
    } else {
      out.push({ time, open: last ? last.close : price, high: price, low: price, close: price, volume: t.amountB });
    }
  }
  return out;
}

/** Raydium's candles plus the buckets it has not indexed yet, from live trades (ascending, pure). */
export function mergeLiveCandles(base: Candle[], live: Candle[]): Candle[] {
  if (!live.length) return base;
  if (!base.length) return live;
  const lastBase = base[base.length - 1];
  const out = [...base];
  for (const c of live) {
    if (c.time < lastBase.time) continue;
    if (c.time === lastBase.time) {
      out[out.length - 1] = { ...lastBase, high: Math.max(lastBase.high, c.high), low: Math.min(lastBase.low, c.low), close: c.close };
    } else {
      const prev = out[out.length - 1];
      out.push({ ...c, open: prev.close });
    }
  }
  return out;
}

export interface TradeRow {
  txid: string;
  owner: string;
  blockTime: number;
  side: "buy" | "sell";
  /** Token amount (ui units). */
  amountA: number;
  /** Quote amount (ui units of the pool's quote asset — SOL, USDC, …). */
  amountB: number;
}

export interface Holder {
  owner: string;
  tokenAccount: string;
  amount: number;
  pctOfSupply: number;
}

export interface TokenState {
  mint: string;
  poolId: string;
  /** 0 live · 1 migrating · 2 graduated */
  status: number;
  /** The asset the coin trades against on the curve. */
  quoteMint: string;
  quoteSymbol: string;
  quoteDecimals: number;
  /** Token program that owns the quote mint (the trade box needs it for Token-2022 quotes). */
  quoteProgram: "spl" | "token2022";
  /** USD price of one quote unit (equals solUsd for SOL pairs). */
  quoteUsd: number;
  /** Price in quote units per token. */
  priceQuote: number;
  priceUsd: number;
  solUsd: number;
  marketCapQuote: number;
  marketCapUsd: number;
  graduationMarketCapUsd: number;
  /** Quote raised so far / graduation target, in quote units. */
  raisedQuote: number;
  targetQuote: number;
  progressBps: number;
  supply: number;
  creator: string;
  vaultA: string;
  updatedAt: number;
  /** Raw curve state + fee rates so the trade box can quote locally. */
  pool: CurvePoolStateJson;
  fees: { protocolFeeRate: string; platformFeeRate: string; creatorFeeRate: string };
  decimals: number;
}

/** SOL/USD from Jupiter's price API (uncached; jobs/scripts use this). */
export async function fetchSolPriceUsd(): Promise<number> {
  const res = await fetch(`https://lite-api.jup.ag/price/v3?ids=${WSOL}`, { cache: "no-store" });
  const data = (await res.json()) as Record<string, { usdPrice?: number }>;
  const p = data[WSOL]?.usdPrice;
  if (!p || !Number.isFinite(p)) throw new Error("no SOL price");
  return p;
}

/** SOL/USD cached one minute (request handlers and pages). */
export const getSolPriceUsd = unstable_cache(fetchSolPriceUsd, ["sol-price-usd"], { revalidate: 60 });

/** Live on-chain state (never cached: it changes every trade). */
export async function getTokenState(network: Network, poolId: string): Promise<TokenState | null> {
  const provider = new LaunchLabProvider(network, LAUNCHLAB_PLATFORM_ID || "11111111111111111111111111111111");
  const [snap, solUsd] = await Promise.all([
    provider.readPool(serverConnection(network), new PublicKey(poolId)),
    getSolPriceUsd().catch(() => 0),
  ]);
  if (!snap) return null;
  const s = snap.state;
  const quote = quoteOrUnknown(snap.quoteMint, s.decimalsB);
  const quoteUsd = quote.mint === SOL_MINT ? solUsd : await getQuotePriceUsd(quote.mint).catch(() => 0);
  const priceQuote = spotPrice(s);
  const mcapQuote = marketCapQuote(s);
  return {
    mint: snap.mint,
    poolId: snap.poolId,
    status: s.status,
    quoteMint: quote.mint,
    quoteSymbol: quote.symbol,
    quoteDecimals: s.decimalsB,
    quoteProgram: quote.program,
    quoteUsd,
    priceQuote,
    priceUsd: priceQuote * quoteUsd,
    solUsd,
    marketCapQuote: mcapQuote,
    marketCapUsd: mcapQuote * quoteUsd,
    graduationMarketCapUsd: graduationPrice(s) * uiAmount(s.supply, s.decimalsA) * quoteUsd,
    raisedQuote: uiAmount(s.realB, s.decimalsB),
    targetQuote: uiAmount(s.totalFundRaisingB, s.decimalsB),
    progressBps: progressBps(s),
    supply: uiAmount(s.supply, s.decimalsA),
    creator: snap.creator,
    vaultA: snap.vaultA,
    updatedAt: Date.now(),
    pool: poolStateToJson(s),
    fees: {
      protocolFeeRate: snap.fees.protocolFeeRate.toString(),
      platformFeeRate: snap.fees.platformFeeRate.toString(),
      creatorFeeRate: snap.fees.creatorFeeRate.toString(),
    },
    decimals: s.decimalsA,
  };
}

interface RaydiumKline {
  t: number;
  o: number;
  h: number;
  l: number;
  c: number;
}

/** Turn Raydium's kline rows into ascending, de-duplicated candles. */
export function toCandles(rows: RaydiumKline[]): Candle[] {
  const byTime = new Map<number, Candle>();
  for (const r of rows) {
    if (![r.t, r.o, r.h, r.l, r.c].every((v) => Number.isFinite(v))) continue;
    byTime.set(r.t, { time: r.t, open: r.o, high: r.h, low: r.l, close: r.c });
  }
  return [...byTime.values()].sort((a, b) => a.time - b.time);
}

export async function fetchCandles(poolId: string, tf: Timeframe, limit = 500): Promise<Candle[]> {
  const res = await fetch(`${RAYDIUM_HISTORY}/kline?poolId=${poolId}&interval=${tf}&limit=${limit}`, { cache: "no-store" });
  if (!res.ok) return [];
  const data = (await res.json()) as { data?: { rows?: RaydiumKline[] } };
  return toCandles(data.data?.rows ?? []);
}

export const getCandles = unstable_cache((poolId: string, tf: Timeframe) => fetchCandles(poolId, tf), ["curve-candles"], { revalidate: 15 });

export const getTrades = unstable_cache(
  async (poolId: string, limit = 50): Promise<TradeRow[]> => {
    const res = await fetch(`${RAYDIUM_HISTORY}/trade?poolId=${poolId}&limit=${Math.min(limit, 100)}`, { cache: "no-store" });
    if (!res.ok) return [];
    const data = (await res.json()) as { data?: { rows?: TradeRow[] } };
    return (data.data?.rows ?? []).filter((t) => t.side === "buy" || t.side === "sell");
  },
  ["curve-trades"],
  { revalidate: 10 }
);

/** Sum of quote volume over the trailing 24 h (pure, for tests). */
export function volume24h(trades: TradeRow[], nowSec = Math.floor(Date.now() / 1000)): number {
  const cutoff = nowSec - 86_400;
  return trades.filter((t) => t.blockTime >= cutoff).reduce((s, t) => s + (Number(t.amountB) || 0), 0);
}

/** Pages Raydium's trade history back 24 h (up to 5 pages of 100). Uncached.
 *  Amounts are in the pool's quote units (SOL for SOL pairs). */
export async function fetch24hVolumeSol(poolId: string): Promise<{ volumeSol: number; trades: number; volume1hSol: number; trades1h: number }> {
    const cutoff = Math.floor(Date.now() / 1000) - 86_400;
    let next: string | undefined;
    let all: TradeRow[] = [];
    for (let page = 0; page < 5; page++) {
      const url = `${RAYDIUM_HISTORY}/trade?poolId=${poolId}&limit=100${next ? `&nextPageKey=${next}` : ""}`;
      const res = await fetch(url, { cache: "no-store" });
      if (!res.ok) break;
      const data = (await res.json()) as { data?: { rows?: TradeRow[]; nextPageKey?: string } };
      const rows = data.data?.rows ?? [];
      all = all.concat(rows);
      next = data.data?.nextPageKey;
      if (!rows.length || !next || rows[rows.length - 1].blockTime < cutoff) break;
    }
    const recent = all.filter((t) => t.blockTime >= cutoff);
    const hourCutoff = Math.floor(Date.now() / 1000) - 3_600;
    const lastHour = recent.filter((t) => t.blockTime >= hourCutoff);
    return {
      volumeSol: volume24h(recent),
      trades: recent.length,
      volume1hSol: lastHour.reduce((s, t) => s + (Number(t.amountB) || 0), 0),
      trades1h: lastHour.length,
    };
}

export const get24hVolumeSol = unstable_cache(fetch24hVolumeSol, ["curve-volume-24h"], { revalidate: 60 });

/** Top holders by token account balance, excluding the curve's own vault. */
export const getHolders = unstable_cache(
  async (network: Network, mint: string, vaultA: string, supply: number, decimals: number): Promise<Holder[]> => {
    const connection = serverConnection(network);
    const largest = await connection.getTokenLargestAccounts(new PublicKey(mint));
    const accounts = largest.value.filter((a) => a.address.toBase58() !== vaultA && Number(a.amount) > 0);
    if (!accounts.length) return [];
    const infos = await connection.getMultipleParsedAccounts(accounts.map((a) => a.address));
    return accounts
      .map((a, i) => {
        const parsed = infos.value[i]?.data as { parsed?: { info?: { owner?: string } } } | undefined;
        const amount = Number(a.amount) / 10 ** decimals;
        return {
          owner: parsed?.parsed?.info?.owner ?? "?",
          tokenAccount: a.address.toBase58(),
          amount,
          pctOfSupply: supply > 0 ? (amount / supply) * 100 : 0,
        };
      })
      .sort((a, b) => b.amount - a.amount);
  },
  ["curve-holders"],
  { revalidate: 60 }
);

export function jupiterSwapUrl(mint: string, quoteMint = SOL_MINT): string {
  return `https://jup.ag/swap/${quoteMint === SOL_MINT ? "SOL" : quoteMint}-${mint}`;
}
export function raydiumLaunchpadUrl(mint: string): string {
  return `https://raydium.io/launchpad/token/?mint=${mint}`;
}
/** Graduated coins trade in a regular Raydium pool. */
export function raydiumSwapUrl(mint: string, quoteMint = SOL_MINT): string {
  return `https://raydium.io/swap/?inputMint=${quoteMint === SOL_MINT ? "sol" : quoteMint}&outputMint=${mint}`;
}
