/**
 * Bonding-curve math for LaunchLab constant-product pools, in bigint.
 *
 * Mirrors the program's arithmetic exactly (verified against the Raydium SDK
 * `Curve` oracle in tests/curve-math.test.ts on a real mainnet pool):
 *   - fees are charged in the quote token (mint B), on the quote amount, and
 *     rounded UP; swap output is rounded DOWN;
 *   - buys are capped at the tokens still for sale (totalSellA − realA); when
 *     the cap binds, the quote actually spent is recomputed from the cap;
 *   - price = (virtualB + realB) / (virtualA − realA), scaled by decimals.
 *
 * Pure and SDK-free so it can run in the browser on every keystroke.
 */

export const RATE_DENOMINATOR = 1_000_000n;
export const BPS_DENOMINATOR = 10_000n;

/** The subset of the on-chain pool account the math needs (raw units). */
export interface CurvePoolState {
  virtualA: bigint;
  virtualB: bigint;
  realA: bigint;
  realB: bigint;
  totalSellA: bigint;
  totalFundRaisingB: bigint;
  supply: bigint;
  decimalsA: number;
  decimalsB: number;
  /** 0 = trading, 1 = migrating, 2 = migrated (LaunchLab `status`). */
  status: number;
}

/** Fee rates out of 1_000_000, as stored on-chain. */
export interface CurveFeeRates {
  /** GlobalConfig.tradeFeeRate (Raydium, 2500 = 0.25%). */
  protocolFeeRate: bigint;
  /** PlatformConfig.feeRate (ours). */
  platformFeeRate: bigint;
  /** PlatformConfig.creatorFeeRate. */
  creatorFeeRate: bigint;
  /** Optional referral fee passed with the trade. */
  shareFeeRate: bigint;
}

export interface FeeSplit {
  total: bigint;
  protocol: bigint;
  platform: bigint;
  creator: bigint;
  share: bigint;
}

export interface BuyQuote {
  side: "buy";
  /** Quote (SOL) actually spent, in raw units — lower than requested when the cap binds. */
  amountIn: bigint;
  /** Tokens received, raw units. */
  amountOut: bigint;
  /** amountOut after slippage tolerance — pass as the on-chain minimum. */
  minAmountOut: bigint;
  fees: FeeSplit;
  priceBefore: number;
  priceAfter: number;
  priceImpactBps: number;
  /** True when the buy would exhaust the curve (graduation-sized buy). */
  cappedByRemaining: boolean;
}

export interface SellQuote {
  side: "sell";
  /** Tokens sold, raw units. */
  amountIn: bigint;
  /** Quote received after fees, raw units. */
  amountOut: bigint;
  minAmountOut: bigint;
  fees: FeeSplit;
  priceBefore: number;
  priceAfter: number;
  priceImpactBps: number;
}

export class CurveError extends Error {}

const max0 = (x: bigint) => (x < 0n ? 0n : x);

/** ceil(amount × rate / 1e6) — the program rounds fees up. */
export function feeOn(amount: bigint, rate: bigint): bigint {
  if (rate === 0n || amount === 0n) return 0n;
  return (amount * rate + RATE_DENOMINATOR - 1n) / RATE_DENOMINATOR;
}

/** The gross amount whose fee-deducted remainder is `postFee` (rounded up). */
export function grossBeforeFee(postFee: bigint, rate: bigint): bigint {
  const keep = RATE_DENOMINATOR - rate;
  return (postFee * RATE_DENOMINATOR + keep - 1n) / keep;
}

export function totalFeeRate(f: CurveFeeRates): bigint {
  const t = f.protocolFeeRate + f.platformFeeRate + f.creatorFeeRate + f.shareFeeRate;
  if (t > RATE_DENOMINATOR) throw new CurveError("total fee rate exceeds 100%");
  return t;
}

/** Split a total fee the way the program does: platform/share/creator floor, protocol remainder. */
export function splitFee(total: bigint, f: CurveFeeRates): FeeSplit {
  const rate = totalFeeRate(f);
  if (rate === 0n) return { total, protocol: total, platform: 0n, creator: 0n, share: 0n };
  const platform = (total * f.platformFeeRate) / rate;
  const share = (total * f.shareFeeRate) / rate;
  const creator = (total * f.creatorFeeRate) / rate;
  return { total, platform, share, creator, protocol: total - platform - share - creator };
}

const reserves = (p: CurvePoolState) => ({
  quote: p.virtualB + p.realB, // input reserve for buys
  base: p.virtualA - p.realA, // output reserve for buys
});

/** Constant-product output for a given input (floored). */
function amountOut(amountIn: bigint, inputReserve: bigint, outputReserve: bigint): bigint {
  return (amountIn * outputReserve) / (inputReserve + amountIn);
}

/** Constant-product input for a given output (ceiled). */
function amountIn(out: bigint, inputReserve: bigint, outputReserve: bigint): bigint {
  const num = inputReserve * out;
  const den = outputReserve - out;
  if (den <= 0n) throw new CurveError("insufficient liquidity");
  return (num + den - 1n) / den;
}

/** Current spot price in quote-per-token (ui units, e.g. SOL per token). */
export function spotPrice(p: CurvePoolState): number {
  const { quote, base } = reserves(p);
  return (Number(quote) / Number(base)) * 10 ** (p.decimalsA - p.decimalsB);
}

/** Price at which the curve completes (== the graduated pool's opening price). */
export function graduationPrice(p: CurvePoolState): number {
  const remainingA = max0(p.totalSellA - p.realA);
  const remainingB = max0(p.totalFundRaisingB - p.realB);
  const { quote, base } = reserves(p);
  return (Number(quote + remainingB) / Number(base - remainingA)) * 10 ** (p.decimalsA - p.decimalsB);
}

/** Quote raised so far, in basis points of the graduation target. */
export function progressBps(p: CurvePoolState): number {
  if (p.totalFundRaisingB === 0n) return 0;
  const bps = (p.realB * BPS_DENOMINATOR) / p.totalFundRaisingB;
  return Math.min(10_000, Number(bps));
}

/** Tokens still purchasable on the curve (raw units). */
export function remainingForSale(p: CurvePoolState): bigint {
  return max0(p.totalSellA - p.realA);
}

export function uiAmount(raw: bigint, decimals: number): number {
  return Number(raw) / 10 ** decimals;
}

export function rawAmount(ui: number | string, decimals: number): bigint {
  const s = String(ui).trim();
  if (!/^\d*\.?\d*$/.test(s) || s === "" || s === ".") throw new CurveError("invalid amount");
  const [int = "0", frac = ""] = s.split(".");
  const fracPadded = (frac + "0".repeat(decimals)).slice(0, decimals);
  return BigInt(int || "0") * 10n ** BigInt(decimals) + BigInt(fracPadded || "0");
}

/** Market cap in quote units: spot price × total supply (pump.fun convention). */
export function marketCapQuote(p: CurvePoolState): number {
  return spotPrice(p) * uiAmount(p.supply, p.decimalsA);
}

export function marketCapAtGraduationQuote(p: CurvePoolState): number {
  return graduationPrice(p) * uiAmount(p.supply, p.decimalsA);
}

export function applySlippage(amount: bigint, slippageBps: number): bigint {
  if (!Number.isInteger(slippageBps) || slippageBps < 0 || slippageBps > 10_000) {
    throw new CurveError("slippage must be 0–10000 bps");
  }
  return (amount * (BPS_DENOMINATOR - BigInt(slippageBps))) / BPS_DENOMINATOR;
}

function impactBps(before: number, after: number): number {
  if (before === 0) return 0;
  return Math.round(((after - before) / before) * 10_000);
}

/**
 * Quote a buy of `quoteIn` raw quote units (lamports for SOL).
 * Matches `Curve.buyExactIn` from the Raydium SDK.
 */
export function quoteBuy(
  p: CurvePoolState,
  quoteIn: bigint,
  fees: CurveFeeRates,
  slippageBps = 0
): BuyQuote {
  if (p.status !== 0) throw new CurveError("curve is no longer trading");
  if (quoteIn <= 0n) throw new CurveError("amount must be positive");
  const rate = totalFeeRate(fees);
  const { quote, base } = reserves(p);

  let fee = feeOn(quoteIn, rate);
  let spent = quoteIn;
  let out = amountOut(quoteIn - fee, quote, base);
  const remaining = remainingForSale(p);
  let capped = false;
  if (out > remaining) {
    capped = true;
    out = remaining;
    const needAfterFee = amountIn(out, quote, base);
    spent = grossBeforeFee(needAfterFee, rate);
    fee = spent - needAfterFee;
  }
  // Dust in → 0 out, same as the program (the UI shows "amount too small").

  const after: CurvePoolState = { ...p, realA: p.realA + out, realB: p.realB + (spent - fee) };
  const priceBefore = spotPrice(p);
  const priceAfter = spotPrice(after);
  return {
    side: "buy",
    amountIn: spent,
    amountOut: out,
    minAmountOut: applySlippage(out, slippageBps),
    fees: splitFee(fee, fees),
    priceBefore,
    priceAfter,
    priceImpactBps: impactBps(priceBefore, priceAfter),
    cappedByRemaining: capped,
  };
}

/**
 * Quote a sell of `tokensIn` raw token units.
 * Matches `Curve.sellExactIn` from the Raydium SDK.
 */
export function quoteSell(
  p: CurvePoolState,
  tokensIn: bigint,
  fees: CurveFeeRates,
  slippageBps = 0
): SellQuote {
  if (p.status !== 0) throw new CurveError("curve is no longer trading");
  if (tokensIn <= 0n) throw new CurveError("amount must be positive");
  if (tokensIn > p.realA) throw new CurveError("more tokens than the curve holds");
  const rate = totalFeeRate(fees);
  const { quote, base } = reserves(p);

  const gross = amountOut(tokensIn, base, quote);
  const fee = feeOn(gross, rate);
  const out = max0(gross - fee);

  const after: CurvePoolState = { ...p, realA: p.realA - tokensIn, realB: p.realB - gross };
  const priceBefore = spotPrice(p);
  const priceAfter = spotPrice(after);
  return {
    side: "sell",
    amountIn: tokensIn,
    amountOut: out,
    minAmountOut: applySlippage(out, slippageBps),
    fees: splitFee(fee, fees),
    priceBefore,
    priceAfter,
    priceImpactBps: impactBps(priceBefore, priceAfter),
  };
}

/** Wire format for pool state (JSON-safe strings), e.g. /api/tokens/[mint]/state. */
export interface CurvePoolStateJson {
  virtualA: string;
  virtualB: string;
  realA: string;
  realB: string;
  totalSellA: string;
  totalFundRaisingB: string;
  supply: string;
  decimalsA: number;
  decimalsB: number;
  status: number;
}

export function poolStateToJson(p: CurvePoolState): CurvePoolStateJson {
  return {
    virtualA: p.virtualA.toString(),
    virtualB: p.virtualB.toString(),
    realA: p.realA.toString(),
    realB: p.realB.toString(),
    totalSellA: p.totalSellA.toString(),
    totalFundRaisingB: p.totalFundRaisingB.toString(),
    supply: p.supply.toString(),
    decimalsA: p.decimalsA,
    decimalsB: p.decimalsB,
    status: p.status,
  };
}

export function poolStateFromJson(j: CurvePoolStateJson): CurvePoolState {
  return {
    virtualA: BigInt(j.virtualA),
    virtualB: BigInt(j.virtualB),
    realA: BigInt(j.realA),
    realB: BigInt(j.realB),
    totalSellA: BigInt(j.totalSellA),
    totalFundRaisingB: BigInt(j.totalFundRaisingB),
    supply: BigInt(j.supply),
    decimalsA: j.decimalsA,
    decimalsB: j.decimalsB,
    status: j.status,
  };
}

/** Build the state from a decoded on-chain `LaunchpadPool` (BN fields). */
export function poolStateFromDecoded(pool: {
  virtualA: { toString(): string };
  virtualB: { toString(): string };
  realA: { toString(): string };
  realB: { toString(): string };
  totalSellA: { toString(): string };
  totalFundRaisingB: { toString(): string };
  supply: { toString(): string };
  mintDecimalsA: number;
  mintDecimalsB: number;
  status: number;
}): CurvePoolState {
  return poolStateFromJson({
    virtualA: pool.virtualA.toString(),
    virtualB: pool.virtualB.toString(),
    realA: pool.realA.toString(),
    realB: pool.realB.toString(),
    totalSellA: pool.totalSellA.toString(),
    totalFundRaisingB: pool.totalFundRaisingB.toString(),
    supply: pool.supply.toString(),
    decimalsA: pool.mintDecimalsA,
    decimalsB: pool.mintDecimalsB,
    status: pool.status,
  });
}

/** Fee rates from decoded config + platform accounts. */
export function feeRatesFromDecoded(
  config: { tradeFeeRate: { toString(): string } },
  platform: { feeRate: { toString(): string }; creatorFeeRate: { toString(): string } },
  shareFeeRate = 0n
): CurveFeeRates {
  return {
    protocolFeeRate: BigInt(config.tradeFeeRate.toString()),
    platformFeeRate: BigInt(platform.feeRate.toString()),
    creatorFeeRate: BigInt(platform.creatorFeeRate.toString()),
    shareFeeRate,
  };
}
