/**
 * Launch liquidity planning. Pools are always NATIVE ETH (currency0 = address(0)) / TOKEN (currency1).
 * price (token1 per token0) = tokenAmount / ethAmount.
 *
 * The on-chain launcher recomputes sqrtPriceX96 and liquidity from (ethAmount, tokenAmount) with the same formulas;
 * the frontend passes the expected sqrtPriceX96 as a cross-check and uses these numbers for display and amount caps.
 */
import { Q192, Q96, isqrt, mulDiv } from "./bigint"
import { getAmount0Delta, getAmount1Delta, getAmountsForLiquidity, getLiquidityForAmount1, getLiquidityForAmounts } from "./liquidityAmounts"
import { MAX_SQRT_PRICE, MIN_SQRT_PRICE, getSqrtPriceAtTick, getTickAtSqrtPrice, maxUsableTick, minUsableTick } from "./tickMath"

export interface LaunchLiquidityInput {
  /** wei of native ETH placed into the pool */
  ethAmount: bigint
  /** raw token units placed into the pool */
  tokenAmount: bigint
  /** total raw token supply (for FDV) */
  totalSupply: bigint
  tickSpacing: number
  /** basis points added on top of computed amounts for amountMax caps (default 50 = 0.5%) */
  slippageBps?: number
}

export interface LaunchLiquidityPlan {
  sqrtPriceX96: bigint
  tickLower: number
  tickUpper: number
  liquidity: bigint
  /** ETH (wei) the position will actually consume, rounded up */
  amount0: bigint
  /** token units the position will actually consume, rounded up */
  amount1: bigint
  amount0Max: bigint
  amount1Max: bigint
  /** ETH left over (refunded to creator by SWEEP) */
  ethDust: bigint
  /** tokens left over (sent to creator) */
  tokenDust: bigint
  /** starting fully diluted valuation in wei */
  fdvWei: bigint
  /** price expressed as wei per 1 whole token (18-decimal-scaled ratio), for display */
  weiPerToken: bigint
}

export const MIN_ETH_LIQUIDITY_WEI = 1_000_000_000_000_000n // 0.001 ETH
export const DEFAULT_SLIPPAGE_BPS = 50

/** sqrtPriceX96 = floor(sqrt(tokenAmount * 2^192 / ethAmount)); same as Solidity Math.sqrt(Math.mulDiv(...)). */
export function computeSqrtPriceX96(ethAmount: bigint, tokenAmount: bigint): bigint {
  if (ethAmount <= 0n || tokenAmount <= 0n) throw new RangeError('amounts must be positive')
  const ratio = mulDiv(tokenAmount, Q192, ethAmount)
  return isqrt(ratio)
}

export function planLaunchLiquidity(input: LaunchLiquidityInput): LaunchLiquidityPlan {
  const { ethAmount, tokenAmount, totalSupply, tickSpacing } = input
  const slippageBps = BigInt(input.slippageBps ?? DEFAULT_SLIPPAGE_BPS)
  if (ethAmount < MIN_ETH_LIQUIDITY_WEI) throw new RangeError('ETH liquidity below minimum')
  if (tokenAmount <= 0n || tokenAmount > totalSupply) throw new RangeError('token amount out of range')
  if (!Number.isInteger(tickSpacing) || tickSpacing <= 0) throw new RangeError('invalid tick spacing')

  const sqrtPriceX96 = computeSqrtPriceX96(ethAmount, tokenAmount)
  if (sqrtPriceX96 < MIN_SQRT_PRICE || sqrtPriceX96 >= MAX_SQRT_PRICE) throw new RangeError('price out of Uniswap range')

  const tickLower = minUsableTick(tickSpacing)
  const tickUpper = maxUsableTick(tickSpacing)
  const sqrtLower = getSqrtPriceAtTick(tickLower)
  const sqrtUpper = getSqrtPriceAtTick(tickUpper)
  if (sqrtPriceX96 <= sqrtLower || sqrtPriceX96 >= sqrtUpper) throw new RangeError('price outside full range')

  const liquidity = getLiquidityForAmounts(sqrtPriceX96, sqrtLower, sqrtUpper, ethAmount, tokenAmount)
  if (liquidity <= 0n) throw new RangeError('liquidity rounds to zero')
  const { amount0, amount1 } = getAmountsForLiquidity(sqrtPriceX96, sqrtLower, sqrtUpper, liquidity)
  if (amount0 > ethAmount || amount1 > tokenAmount) throw new Error('internal: rounded amounts exceed inputs')

  const amount0Max = amount0 + (amount0 * slippageBps) / 10_000n
  const amount1Max = amount1 + (amount1 * slippageBps) / 10_000n

  return {
    sqrtPriceX96,
    tickLower,
    tickUpper,
    liquidity,
    amount0,
    amount1,
    amount0Max,
    amount1Max,
    ethDust: ethAmount - amount0,
    tokenDust: tokenAmount - amount1,
    fdvWei: mulDiv(totalSupply, ethAmount, tokenAmount),
    weiPerToken: mulDiv(ethAmount, 10n ** 18n, tokenAmount),
  }
}

/** Convenience: token units for a percentage of supply, in basis points (10000 = 100%). */
export function tokensForPoolBps(totalSupply: bigint, bps: number): bigint {
  if (!Number.isInteger(bps) || bps < 1 || bps > 10_000) throw new RangeError('bps out of range')
  return (totalSupply * BigInt(bps)) / 10_000n
}

// ───────────────────────────── "No seed ETH" (tokens-only) launches ─────────────────────────────

export interface SingleSidedInput {
  /** raw token units placed into the pool */
  tokenAmount: bigint
  /** total raw token supply (defines the starting price together with fdvWei) */
  totalSupply: bigint
  /** starting fully diluted valuation in wei: price (token per ETH) = totalSupply / fdvWei */
  fdvWei: bigint
  tickSpacing: number
}

export interface SingleSidedPlan {
  sqrtPriceX96: bigint
  tickLower: number
  tickUpper: number
  liquidity: bigint
  /** tokens the position will actually consume (rounded up), <= tokenAmount */
  amount1: bigint
  tokenDust: bigint
  fdvWei: bigint
  weiPerToken: bigint
}

export const MIN_STARTING_FDV_WEI = 10n ** 15n // 0.001 ETH

/** Floor division that works for negative ticks (Solidity-style toward -infinity). */
export function floorToSpacing(tick: number, spacing: number): number {
  return Math.floor(tick / spacing) * spacing
}

/**
 * Tokens-only position from MIN tick up to the starting price. The pool holds no ETH until the first buyer;
 * buys move the price down (in token-per-ETH terms) into the position's range.
 * Mirrors MemeLauncher's on-chain computation for `ethAmount == 0`.
 */
export function planSingleSidedLiquidity(input: SingleSidedInput): SingleSidedPlan {
  const { tokenAmount, totalSupply, fdvWei, tickSpacing } = input
  if (tokenAmount <= 0n || tokenAmount > totalSupply) throw new RangeError('token amount out of range')
  if (fdvWei < MIN_STARTING_FDV_WEI) throw new RangeError('starting market cap below minimum')
  if (!Number.isInteger(tickSpacing) || tickSpacing <= 0) throw new RangeError('invalid tick spacing')

  // price = token1 per token0 = totalSupply / fdvWei  →  same formula as the two-sided case with (eth = fdv, token = supply)
  const sqrtPriceX96 = computeSqrtPriceX96(fdvWei, totalSupply)
  if (sqrtPriceX96 < MIN_SQRT_PRICE || sqrtPriceX96 >= MAX_SQRT_PRICE) throw new RangeError('price out of Uniswap range')

  const tickLower = minUsableTick(tickSpacing)
  const tickUpper = floorToSpacing(getTickAtSqrtPrice(sqrtPriceX96), tickSpacing)
  if (tickUpper <= tickLower) throw new RangeError('starting price too low for this tick spacing')

  const sqrtLower = getSqrtPriceAtTick(tickLower)
  const sqrtUpper = getSqrtPriceAtTick(tickUpper)
  let liquidity = getLiquidityForAmount1(sqrtLower, sqrtUpper, tokenAmount)
  if (liquidity <= 0n) throw new RangeError('liquidity rounds to zero')
  let amount1 = getAmount1Delta(sqrtLower, sqrtUpper, liquidity, true)
  for (let i = 0; i < 32 && amount1 > tokenAmount; i++) {
    liquidity -= 1n
    amount1 = getAmount1Delta(sqrtLower, sqrtUpper, liquidity, true)
  }
  if (amount1 > tokenAmount) throw new Error('internal: rounded amount exceeds input')

  return {
    sqrtPriceX96,
    tickLower,
    tickUpper,
    liquidity,
    amount1,
    tokenDust: tokenAmount - amount1,
    fdvWei,
    weiPerToken: mulDiv(fdvWei, 10n ** 18n, totalSupply),
  }
}

/** Lock presets offered in the UI (days). 0 = no lock. */
export const LOCK_PRESETS_DAYS = [0, 30, 90, 180, 365] as const
export const MAX_LOCK_DAYS = 3650

// ───────────────────────────── LP fee ─────────────────────────────

/** LP fee bounds in pips (1e6 = 100%): 0.01% .. 10%. Mirrors MemeLauncher.MIN_LP_FEE / MAX_LP_FEE. */
export const MIN_LP_FEE = 100
export const MAX_LP_FEE = 100_000
/** Fee presets shown as chips (pips). */
export const LP_FEE_PRESETS = [500, 3000, 10_000] as const

/** Tick spacing for a fee: clamp(fee / 50, 1, 200). Mirrors MemeLauncher.spacingForFee. */
export function spacingForFee(fee: number): number {
  return Math.min(200, Math.max(1, Math.floor(fee / 50)))
}

export function isSupportedFee(fee: number, tickSpacing: number): boolean {
  return Number.isInteger(fee) && fee >= MIN_LP_FEE && fee <= MAX_LP_FEE && tickSpacing === spacingForFee(fee)
}

/** "1.25" (percent string) -> pips, rounded to 0.01% steps. */
export function percentToFee(percent: string | number): number {
  const n = typeof percent === 'string' ? Number(percent) : percent
  if (!Number.isFinite(n)) return NaN
  return Math.round(n * 10_000)
}

export function feeToPercent(fee: number): string {
  return (fee / 10_000).toString()
}

// ───────────────────────────── First buy (creator swap in the launch transaction) ─────────────────────────────

export interface FirstBuyInput {
  /** pool price right after initialize */
  sqrtPriceX96: bigint
  /** position range */
  tickLower: number
  tickUpper: number
  liquidity: bigint
  /** LP fee in pips */
  fee: number
  /** wei of ETH spent */
  ethIn: bigint
}

export interface FirstBuyResult {
  /** tokens received (raw units) */
  tokensOut: bigint
  /** ETH actually consumed by the pool (may be less than ethIn if the whole range is bought out) */
  ethUsed: bigint
  /** pool price after the buy */
  sqrtPriceAfterX96: bigint
  /** average price paid, wei per whole token (18-dec scaled) */
  weiPerTokenPaid: bigint
}

/**
 * Simulates an exact-input ETH → token swap in the freshly created pool (zeroForOne). Mirrors Uniswap's
 * SwapMath for a single liquidity range: the fee is taken from the input, the price moves along the constant
 * product inside the range and stops at the lower edge if the whole range is consumed. Since the launch
 * transaction creates the pool and buys atomically, this is exact up to rounding.
 */
export function simulateFirstBuy(input: FirstBuyInput): FirstBuyResult {
  const { tickLower, tickUpper, liquidity, fee, ethIn } = input
  if (ethIn <= 0n || liquidity <= 0n) return { tokensOut: 0n, ethUsed: 0n, sqrtPriceAfterX96: input.sqrtPriceX96, weiPerTokenPaid: 0n }
  const sqrtLower = getSqrtPriceAtTick(tickLower)
  const sqrtUpper = getSqrtPriceAtTick(tickUpper)
  // Above the range (tokens-only launch) the price falls to the range's upper edge without any liquidity in between.
  const sqrtP = input.sqrtPriceX96 > sqrtUpper ? sqrtUpper : input.sqrtPriceX96
  const feeDen = 1_000_000n
  const amountInLessFee = (ethIn * (feeDen - BigInt(fee))) / feeDen
  // next sqrt price for an exact amount0 input (rounding up, as in SqrtPriceMath.getNextSqrtPriceFromAmount0RoundingUp)
  const numerator = liquidity * Q96 * sqrtP
  const denominator = liquidity * Q96 + amountInLessFee * sqrtP
  let next = (numerator + denominator - 1n) / denominator
  let ethUsed = ethIn
  if (next < sqrtLower) {
    // the buy exhausts the range: only the ETH needed to reach the lower edge is consumed
    next = sqrtLower
    const amount0Needed = getAmount0Delta(sqrtLower, sqrtP, liquidity, true)
    ethUsed = (amount0Needed * feeDen + (feeDen - BigInt(fee)) - 1n) / (feeDen - BigInt(fee))
    if (ethUsed > ethIn) ethUsed = ethIn
  }
  const tokensOut = getAmount1Delta(next, sqrtP, liquidity, false)
  return {
    tokensOut,
    ethUsed,
    sqrtPriceAfterX96: next,
    weiPerTokenPaid: tokensOut > 0n ? mulDiv(ethUsed, 10n ** 18n, tokensOut) : 0n,
  }
}

/** Minimum tokens-out guard for the on-chain first buy: simulated amount minus `toleranceBps`. */
export function firstBuyMinOut(tokensOut: bigint, toleranceBps = 300): bigint {
  return (tokensOut * BigInt(10_000 - toleranceBps)) / 10_000n
}

/** Upper bound for the creator's first buy (wei): 10 ETH. */
export const MAX_FIRST_BUY_WEI = 10n * 10n ** 18n
/** First-buy chips offered in the UI (ETH). */
export const FIRST_BUY_PRESETS_ETH = ['0.005', '0.01', '0.05', '0.1'] as const
