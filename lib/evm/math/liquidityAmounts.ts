/**
 * bigint port of Uniswap v4-periphery `LiquidityAmounts` and v4-core `SqrtPriceMath` delta helpers
 * (the rounding-up variants used when minting).
 */
import { Q96, divRoundingUp, min, mulDiv, mulDivRoundingUp } from "./bigint"

function sorted(a: bigint, b: bigint): [bigint, bigint] {
  return a > b ? [b, a] : [a, b]
}

export function getLiquidityForAmount0(sqrtA: bigint, sqrtB: bigint, amount0: bigint): bigint {
  ;[sqrtA, sqrtB] = sorted(sqrtA, sqrtB)
  const intermediate = mulDiv(sqrtA, sqrtB, Q96)
  return mulDiv(amount0, intermediate, sqrtB - sqrtA)
}

export function getLiquidityForAmount1(sqrtA: bigint, sqrtB: bigint, amount1: bigint): bigint {
  ;[sqrtA, sqrtB] = sorted(sqrtA, sqrtB)
  return mulDiv(amount1, Q96, sqrtB - sqrtA)
}

export function getLiquidityForAmounts(
  sqrtP: bigint,
  sqrtA: bigint,
  sqrtB: bigint,
  amount0: bigint,
  amount1: bigint,
): bigint {
  ;[sqrtA, sqrtB] = sorted(sqrtA, sqrtB)
  if (sqrtP <= sqrtA) return getLiquidityForAmount0(sqrtA, sqrtB, amount0)
  if (sqrtP < sqrtB) return min(getLiquidityForAmount0(sqrtP, sqrtB, amount0), getLiquidityForAmount1(sqrtA, sqrtP, amount1))
  return getLiquidityForAmount1(sqrtA, sqrtB, amount1)
}

/** amount0 owed for `liquidity` between two prices, rounded up (as charged on mint). */
export function getAmount0Delta(sqrtA: bigint, sqrtB: bigint, liquidity: bigint, roundUp = true): bigint {
  ;[sqrtA, sqrtB] = sorted(sqrtA, sqrtB)
  const numerator1 = liquidity << 96n
  const numerator2 = sqrtB - sqrtA
  if (sqrtA <= 0n) throw new RangeError('sqrtA must be > 0')
  return roundUp
    ? divRoundingUp(mulDivRoundingUp(numerator1, numerator2, sqrtB), sqrtA)
    : mulDiv(numerator1, numerator2, sqrtB) / sqrtA
}

/** amount1 owed for `liquidity` between two prices, rounded up (as charged on mint). */
export function getAmount1Delta(sqrtA: bigint, sqrtB: bigint, liquidity: bigint, roundUp = true): bigint {
  ;[sqrtA, sqrtB] = sorted(sqrtA, sqrtB)
  return roundUp ? mulDivRoundingUp(liquidity, sqrtB - sqrtA, Q96) : mulDiv(liquidity, sqrtB - sqrtA, Q96)
}

/** Amounts required to mint `liquidity` at current price `sqrtP` in [sqrtA, sqrtB], rounded up. */
export function getAmountsForLiquidity(
  sqrtP: bigint,
  sqrtA: bigint,
  sqrtB: bigint,
  liquidity: bigint,
): { amount0: bigint; amount1: bigint } {
  ;[sqrtA, sqrtB] = sorted(sqrtA, sqrtB)
  if (sqrtP <= sqrtA) return { amount0: getAmount0Delta(sqrtA, sqrtB, liquidity), amount1: 0n }
  if (sqrtP < sqrtB) return { amount0: getAmount0Delta(sqrtP, sqrtB, liquidity), amount1: getAmount1Delta(sqrtA, sqrtP, liquidity) }
  return { amount0: 0n, amount1: getAmount1Delta(sqrtA, sqrtB, liquidity) }
}
