import { describe, expect, it } from "vitest";
import BN from "bn.js";
import fixture from "./fixtures/launchlab-pool.json";
import {
  applySlippage,
  feeOn,
  feeRatesFromDecoded,
  graduationPrice,
  grossBeforeFee,
  marketCapQuote,
  poolStateFromJson,
  poolStateToJson,
  progressBps,
  quoteBuy,
  quoteSell,
  rawAmount,
  remainingForSale,
  spotPrice,
  splitFee,
  type CurvePoolState,
} from "../lib/curve/math";

const bn = (v: bigint | string | number) => new BN(v.toString());
const F = fixture as unknown as {
  listRow: { finishingRate: number } | null;
  pool: Record<string, string | number>;
  config: Record<string, string | number>;
  platform: Record<string, string | number>;
  klines: { c: number }[];
  trades: { side: string; amountA: number; amountB: number; blockTime: number }[];
};

const pool: CurvePoolState = poolStateFromJson({
  virtualA: F.pool.virtualA as string,
  virtualB: F.pool.virtualB as string,
  realA: F.pool.realA as string,
  realB: F.pool.realB as string,
  totalSellA: F.pool.totalSellA as string,
  totalFundRaisingB: F.pool.totalFundRaisingB as string,
  supply: F.pool.supply as string,
  decimalsA: F.pool.mintDecimalsA as number,
  decimalsB: F.pool.mintDecimalsB as number,
  status: F.pool.status as number,
});
const fees = feeRatesFromDecoded(
  { tradeFeeRate: F.config.tradeFeeRate as string },
  { feeRate: F.platform.feeRate as string, creatorFeeRate: F.platform.creatorFeeRate as string }
);
/** Our production fee config (0.25 + 0.50 + 0.25). */
const ourFees = { protocolFeeRate: 2500n, platformFeeRate: 5000n, creatorFeeRate: 2500n, shareFeeRate: 0n };

/** Same pool state as SDK BN objects, for the oracle. */
const sdkPool = {
  virtualA: bn(pool.virtualA),
  virtualB: bn(pool.virtualB),
  realA: bn(pool.realA),
  realB: bn(pool.realB),
  totalSellA: bn(pool.totalSellA),
  totalFundRaisingB: bn(pool.totalFundRaisingB),
};
const sdkFees = (f: typeof fees) => ({
  protocolFeeRate: bn(f.protocolFeeRate),
  platformFeeRate: bn(f.platformFeeRate),
  creatorFeeRate: bn(f.creatorFeeRate),
  shareFeeRate: bn(f.shareFeeRate),
});

const LAMPORTS = 1_000_000_000n;
const buyAmounts = [1n, 1_000n, 123_456n, 10_000_000n, LAMPORTS / 100n, LAMPORTS, 5n * LAMPORTS, 77n * LAMPORTS, 200n * LAMPORTS];

describe("curve math vs Raydium SDK oracle (real mainnet pool)", () => {
  it("fixture is a live constant-product SOL pool", () => {
    expect(F.config.curveType).toBe(0);
    expect(pool.status).toBe(0);
    expect(pool.decimalsB).toBe(9);
  });

  it("quoteBuy matches Curve.buyExactIn for many sizes, including the sell-out cap", async () => {
    const { Curve } = await import("@raydium-io/raydium-sdk-v2");
    for (const f of [fees, ourFees]) {
      for (const amt of buyAmounts) {
        const mine = quoteBuy(pool, amt, f);
        const oracle = Curve.buyExactIn({
          poolInfo: sdkPool,
          amountB: bn(amt),
          ...sdkFees(f),
          curveType: 0,
          transferFeeConfigA: undefined,
          transferFeeConfigB: undefined,
          slot: 0,
        });
        expect(mine.amountOut.toString(), `out for ${amt}`).toBe(oracle.amountA.amount.toString());
        expect(mine.amountIn.toString(), `in for ${amt}`).toBe(oracle.amountB.toString());
        expect(mine.fees.platform.toString()).toBe(oracle.splitFee.platformFee.toString());
        expect(mine.fees.creator.toString()).toBe(oracle.splitFee.creatorFee.toString());
        expect(mine.fees.protocol.toString()).toBe(oracle.splitFee.protocolFee.toString());
        expect(mine.fees.share.toString()).toBe(oracle.splitFee.shareFee.toString());
      }
    }
    const huge = quoteBuy(pool, 200n * LAMPORTS, fees);
    expect(huge.cappedByRemaining).toBe(true);
    expect(huge.amountOut).toBe(remainingForSale(pool));
    expect(huge.amountIn).toBeLessThan(200n * LAMPORTS);
  });

  it("quoteSell matches Curve.sellExactIn", async () => {
    const { Curve } = await import("@raydium-io/raydium-sdk-v2");
    const sells = [1n, 1_000_000n, 632_804_356_151n, pool.realA / 3n, pool.realA];
    for (const f of [fees, ourFees]) {
      for (const amt of sells) {
        const mine = quoteSell(pool, amt, f);
        const oracle = Curve.sellExactIn({
          poolInfo: sdkPool,
          amountA: bn(amt),
          ...sdkFees(f),
          curveType: 0,
          transferFeeConfigA: undefined,
          transferFeeConfigB: undefined,
          slot: 0,
        });
        expect(mine.amountOut.toString(), `sell ${amt}`).toBe(oracle.amountB.toString());
        expect(mine.fees.platform.toString()).toBe(oracle.splitFee.platformFee.toString());
        expect(mine.fees.protocol.toString()).toBe(oracle.splitFee.protocolFee.toString());
      }
    }
  });

  it("spot price matches the SDK and the most recent real trade", async () => {
    const { Curve } = await import("@raydium-io/raydium-sdk-v2");
    const sdkPrice = Curve.getPrice({ poolInfo: sdkPool, decimalA: pool.decimalsA, decimalB: pool.decimalsB, curveType: 0 }).toNumber();
    expect(spotPrice(pool) / sdkPrice).toBeCloseTo(1, 9);
    // Newest trade's effective price (after fees, so a few % off spot) — a
    // loose sanity check that units/decimals are right.
    const newest = [...F.trades].sort((a, b) => b.blockTime - a.blockTime)[0];
    if (newest) {
      const effective = newest.amountB / newest.amountA;
      expect(spotPrice(pool) / effective).toBeGreaterThan(0.85);
      expect(spotPrice(pool) / effective).toBeLessThan(1.15);
    }
  });

  it("progress matches Raydium's finishingRate and graduation price matches the SDK end price", async () => {
    const { Curve } = await import("@raydium-io/raydium-sdk-v2");
    if (F.listRow) expect(progressBps(pool) / 100).toBeCloseTo(F.listRow.finishingRate, 1);
    expect(progressBps(pool)).toBe(Number((pool.realB * 10_000n) / pool.totalFundRaisingB));
    const sdkEnd = Curve.getPoolEndPriceReal({
      poolInfo: { ...sdkPool, migrateFee: bn(0) } as never,
      decimalA: pool.decimalsA,
      decimalB: pool.decimalsB,
      curveType: 0,
    }).toNumber();
    expect(graduationPrice(pool) / sdkEnd).toBeCloseTo(1, 6);
    expect(graduationPrice(pool)).toBeGreaterThan(spotPrice(pool));
  });

  it("a buy then selling everything back loses about two fees", () => {
    const buy = quoteBuy(pool, LAMPORTS, ourFees);
    const after: CurvePoolState = { ...pool, realA: pool.realA + buy.amountOut, realB: pool.realB + buy.amountIn - buy.fees.total };
    const sell = quoteSell(after, buy.amountOut, ourFees);
    const lost = Number(LAMPORTS - sell.amountOut) / Number(LAMPORTS);
    expect(lost).toBeGreaterThan(0.019); // 2 × 1.00% minus rounding
    expect(lost).toBeLessThan(0.021);
  });

  it("fee helpers round the way the program does and the split sums", () => {
    expect(feeOn(1_000_000n, 10_000n)).toBe(10_000n);
    expect(feeOn(1n, 10_000n)).toBe(1n); // rounds up
    expect(feeOn(100n, 0n)).toBe(0n);
    expect(grossBeforeFee(990_000n, 10_000n)).toBe(1_000_000n);
    const s = splitFee(1_000_003n, ourFees);
    expect(s.platform + s.creator + s.protocol + s.share).toBe(1_000_003n);
    expect(s.platform).toBe(500_001n);
    expect(s.creator).toBe(250_000n);
  });

  it("slippage, raw/ui conversion and market cap", () => {
    expect(applySlippage(10_000n, 500)).toBe(9_500n);
    expect(() => applySlippage(1n, 10_001)).toThrow();
    expect(rawAmount("1.5", 9)).toBe(1_500_000_000n);
    expect(rawAmount("0.000000001", 9)).toBe(1n);
    expect(rawAmount("1000000000", 6)).toBe(1_000_000_000_000_000n);
    expect(() => rawAmount("1,5", 9)).toThrow();
    expect(marketCapQuote(pool)).toBeCloseTo(spotPrice(pool) * Number(pool.supply) / 1e6, 6);
    const q = quoteBuy(pool, LAMPORTS, ourFees, 500);
    expect(q.minAmountOut).toBe(applySlippage(q.amountOut, 500));
    expect(q.priceAfter).toBeGreaterThan(q.priceBefore);
    expect(q.priceImpactBps).toBeGreaterThan(0);
  });

  it("refuses non-trading pools and bad inputs, returns 0 for dust", () => {
    expect(() => quoteBuy({ ...pool, status: 2 }, LAMPORTS, ourFees)).toThrow(/no longer trading/);
    expect(() => quoteBuy(pool, 0n, ourFees)).toThrow(/positive/);
    expect(quoteBuy(pool, 1n, ourFees).amountOut).toBe(0n);
    expect(quoteSell(pool, 1n, ourFees).amountOut).toBe(0n);
    expect(() => quoteSell(pool, pool.realA + 1n, ourFees)).toThrow(/more tokens/);
    expect(poolStateFromJson(poolStateToJson(pool))).toEqual(pool);
  });
});
