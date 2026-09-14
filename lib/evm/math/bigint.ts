export const Q96 = 1n << 96n
export const Q128 = 1n << 128n
export const Q192 = 1n << 192n
export const MAX_UINT256 = (1n << 256n) - 1n
export const MAX_UINT160 = (1n << 160n) - 1n
export const MAX_UINT128 = (1n << 128n) - 1n

/** floor(sqrt(n)) for non-negative bigint (Newton's method). */
export function isqrt(n: bigint): bigint {
  if (n < 0n) throw new RangeError('isqrt of negative')
  if (n < 2n) return n
  let x0 = 1n << BigInt(Math.ceil(n.toString(2).length / 2))
  for (;;) {
    const x1 = (x0 + n / x0) >> 1n
    if (x1 >= x0) return x0
    x0 = x1
  }
}

export function mulDiv(a: bigint, b: bigint, denominator: bigint): bigint {
  if (denominator === 0n) throw new RangeError('division by zero')
  return (a * b) / denominator
}

export function mulDivRoundingUp(a: bigint, b: bigint, denominator: bigint): bigint {
  if (denominator === 0n) throw new RangeError('division by zero')
  const p = a * b
  const r = p / denominator
  return p % denominator === 0n ? r : r + 1n
}

export function divRoundingUp(a: bigint, b: bigint): bigint {
  if (b === 0n) throw new RangeError('division by zero')
  const r = a / b
  return a % b === 0n ? r : r + 1n
}

export function min(a: bigint, b: bigint): bigint {
  return a < b ? a : b
}
export function max(a: bigint, b: bigint): bigint {
  return a > b ? a : b
}
export function abs(a: bigint): bigint {
  return a < 0n ? -a : a
}
