/**
 * Pure candle + trade types and helpers, shared by the server (routes, jobs)
 * and the browser (chart, live stream). No server imports here.
 */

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

