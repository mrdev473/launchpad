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
