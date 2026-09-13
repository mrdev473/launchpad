import { describe, expect, it } from "vitest";
import { toCandles, volume24h } from "../lib/token-data";

describe("token data helpers", () => {
  it("sorts, de-duplicates and drops malformed klines", () => {
    const c = toCandles([
      { t: 200, o: 1, h: 2, l: 0.5, c: 1.5 },
      { t: 100, o: 1, h: 1, l: 1, c: 1 },
      { t: 200, o: 1.1, h: 2.1, l: 0.6, c: 1.6 }, // later duplicate wins
      { t: 300, o: NaN, h: 1, l: 1, c: 1 },
    ]);
    expect(c.map((x) => x.time)).toEqual([100, 200]);
    expect(c[1].close).toBe(1.6);
  });

  it("sums only the trailing 24h of quote volume", () => {
    const now = 1_000_000;
    const v = volume24h(
      [
        { txid: "a", owner: "x", blockTime: now - 10, side: "buy", amountA: 1, amountB: 0.5 },
        { txid: "b", owner: "x", blockTime: now - 86_399, side: "sell", amountA: 1, amountB: 0.25 },
        { txid: "c", owner: "x", blockTime: now - 90_000, side: "buy", amountA: 1, amountB: 5 },
      ],
      now
    );
    expect(v).toBeCloseTo(0.75, 9);
  });
});

import { trailing24h } from "../lib/token-data";

describe("trailing24h", () => {
  const now = 1_000_000;
  it("computes change vs the last close before the window and samples ≤ 48 points", () => {
    const candles = Array.from({ length: 200 }, (_, i) => {
      const t = now - 200 * 900 + i * 900; // 15m steps over ~50h
      return { time: t, open: 1 + i * 0.01, high: 2, low: 0.5, close: 1 + i * 0.01 };
    });
    const r = trailing24h(candles, now);
    expect(r.sparkline.length).toBeLessThanOrEqual(48);
    expect(r.sparkline.length).toBeGreaterThan(10);
    // Last close ≈ 2.99, reference ≈ close 24h earlier (96 candles back) ≈ 2.03
    expect(r.changePct).toBeGreaterThan(40);
    expect(r.changePct).toBeLessThan(50);
  });
  it("handles a coin younger than 24h and an empty series", () => {
    expect(trailing24h([], now)).toEqual({ changePct: null, sparkline: [] });
    const r = trailing24h([{ time: now - 600, open: 1, high: 1, low: 1, close: 1.5 }], now);
    expect(r.changePct).toBeCloseTo(50, 6);
    expect(r.sparkline).toEqual([1.5]);
  });
});
