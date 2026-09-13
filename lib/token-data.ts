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
  spotPrice,
  uiAmount,
} from "@/lib/curve/math";
import { LAUNCHLAB_PLATFORM_ID } from "@/lib/curve/params";
import type { Network } from "@/lib/network";
import { serverConnection } from "@/lib/server-rpc";

const WSOL = "So11111111111111111111111111111111111111112";
const RAYDIUM_HISTORY = "https://launch-history-v1.raydium.io";

export type Timeframe = "1m" | "5m" | "15m";
export const TIMEFRAMES: Timeframe[] = ["1m", "5m", "15m"];

export interface Candle {
  /** Unix seconds (bucket start). */
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
}

export interface TradeRow {
  txid: string;
  owner: string;
  blockTime: number;
  side: "buy" | "sell";
  /** Token amount (ui units). */
  amountA: number;
  /** Quote amount (ui units, SOL). */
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
  priceSol: number;
  priceUsd: number;
  solUsd: number;
  marketCapSol: number;
  marketCapUsd: number;
  graduationMarketCapUsd: number;
  raisedSol: number;
  targetSol: number;
  progressBps: number;
  supply: number;
  creator: string;
  vaultA: string;
  updatedAt: number;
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
  const priceSol = spotPrice(s);
  const mcapSol = marketCapQuote(s);
  return {
    mint: snap.mint,
    poolId: snap.poolId,
    status: s.status,
    priceSol,
    priceUsd: priceSol * solUsd,
    solUsd,
    marketCapSol: mcapSol,
    marketCapUsd: mcapSol * solUsd,
    graduationMarketCapUsd: graduationPrice(s) * uiAmount(s.supply, s.decimalsA) * solUsd,
    raisedSol: uiAmount(s.realB, s.decimalsB),
    targetSol: uiAmount(s.totalFundRaisingB, s.decimalsB),
    progressBps: progressBps(s),
    supply: uiAmount(s.supply, s.decimalsA),
    creator: snap.creator,
    vaultA: snap.vaultA,
    updatedAt: Date.now(),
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

export const getCandles = unstable_cache(
  async (poolId: string, tf: Timeframe): Promise<Candle[]> => {
    const res = await fetch(`${RAYDIUM_HISTORY}/kline?poolId=${poolId}&interval=${tf}&limit=500`, { cache: "no-store" });
    if (!res.ok) return [];
    const data = (await res.json()) as { data?: { rows?: RaydiumKline[] } };
    return toCandles(data.data?.rows ?? []);
  },
  ["curve-candles"],
  { revalidate: 15 }
);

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

/** Pages Raydium's trade history back 24 h (up to 5 pages of 100). Uncached. */
export async function fetch24hVolumeSol(poolId: string): Promise<{ volumeSol: number; trades: number }> {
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
    return { volumeSol: volume24h(recent), trades: recent.length };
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

export function jupiterSwapUrl(mint: string): string {
  return `https://jup.ag/swap/SOL-${mint}`;
}
export function raydiumLaunchpadUrl(mint: string): string {
  return `https://raydium.io/launchpad/token/?mint=${mint}`;
}
