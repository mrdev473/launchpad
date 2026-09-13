import { describe, expect, it } from "vitest";
import { allocate, attributeFees } from "../lib/jobs/creator-payouts";

describe("creator payouts math", () => {
  it("attributes 0.25% of each trade's SOL amount", () => {
    const fee = attributeFees([
      { txid: "a", owner: "x", blockTime: 1, side: "buy", amountA: 1, amountB: 1 }, // 1 SOL
      { txid: "b", owner: "x", blockTime: 2, side: "sell", amountA: 1, amountB: 0.5 },
    ], 2_500n);
    expect(fee).toBe(3_750_000n); // 0.00375 SOL
  });
  it("allocates pro-rata with the remainder on the last coin so totals match exactly", () => {
    const out = allocate(1_000_001n, new Map([["a", 1n], ["b", 1n], ["c", 1n]]));
    expect([...out.values()].reduce((s, v) => s + v, 0n)).toBe(1_000_001n);
    expect(out.get("a")).toBe(333_333n);
    expect(out.get("c")).toBe(333_335n);
    expect(allocate(5n, new Map()).size).toBe(0);
    expect(allocate(0n, new Map([["a", 1n]])).size).toBe(0);
  });
});
