/**
 * bigint port of Uniswap v4-core `TickMath` (identical to v3). Verified in tests against @uniswap/v3-sdk.
 */
import { MAX_UINT256 } from "./bigint"

export const MIN_TICK = -887272
export const MAX_TICK = 887272
export const MIN_SQRT_PRICE = 4295128739n
export const MAX_SQRT_PRICE = 1461446703485210103287273052203988822378723970342n

export function getSqrtPriceAtTick(tick: number): bigint {
  if (!Number.isInteger(tick) || tick < MIN_TICK || tick > MAX_TICK) throw new RangeError(`tick out of range: ${tick}`)
  const absTick = BigInt(Math.abs(tick))
  let ratio = (absTick & 0x1n) !== 0n ? 0xfffcb933bd6fad37aa2d162d1a594001n : 0x100000000000000000000000000000000n
  const mul = (mask: bigint, c: bigint) => {
    if ((absTick & mask) !== 0n) ratio = (ratio * c) >> 128n
  }
  mul(0x2n, 0xfff97272373d413259a46990580e213an)
  mul(0x4n, 0xfff2e50f5f656932ef12357cf3c7fdccn)
  mul(0x8n, 0xffe5caca7e10e4e61c3624eaa0941cd0n)
  mul(0x10n, 0xffcb9843d60f6159c9db58835c926644n)
  mul(0x20n, 0xff973b41fa98c081472e6896dfb254c0n)
  mul(0x40n, 0xff2ea16466c96a3843ec78b326b52861n)
  mul(0x80n, 0xfe5dee046a99a2a811c461f1969c3053n)
  mul(0x100n, 0xfcbe86c7900a88aedcffc83b479aa3a4n)
  mul(0x200n, 0xf987a7253ac413176f2b074cf7815e54n)
  mul(0x400n, 0xf3392b0822b70005940c7a398e4b70f3n)
  mul(0x800n, 0xe7159475a2c29b7443b29c7fa6e889d9n)
  mul(0x1000n, 0xd097f3bdfd2022b8845ad8f792aa5825n)
  mul(0x2000n, 0xa9f746462d870fdf8a65dc1f90e061e5n)
  mul(0x4000n, 0x70d869a156d2a1b890bb3df62baf32f7n)
  mul(0x8000n, 0x31be135f97d08fd981231505542fcfa6n)
  mul(0x10000n, 0x9aa508b5b7a84e1c677de54f3e99bc9n)
  mul(0x20000n, 0x5d6af8dedb81196699c329225ee604n)
  mul(0x40000n, 0x2216e584f5fa1ea926041bedfe98n)
  mul(0x80000n, 0x48a170391f7dc42444e8fa2n)
  if (tick > 0) ratio = MAX_UINT256 / ratio
  // round up to Q96 (from Q128)
  return (ratio >> 32n) + (ratio % (1n << 32n) === 0n ? 0n : 1n)
}

/** Largest usable tick range for a given tick spacing (mirrors `TickMath.minUsableTick/maxUsableTick`). */
export function minUsableTick(tickSpacing: number): number {
  return Math.ceil(MIN_TICK / tickSpacing) * tickSpacing
}
export function maxUsableTick(tickSpacing: number): number {
  return Math.floor(MAX_TICK / tickSpacing) * tickSpacing
}

/** Binary-search inverse of getSqrtPriceAtTick (floor tick). Only used for display. */
export function getTickAtSqrtPrice(sqrtPriceX96: bigint): number {
  if (sqrtPriceX96 < MIN_SQRT_PRICE || sqrtPriceX96 >= MAX_SQRT_PRICE) throw new RangeError('sqrtPrice out of range')
  let lo = MIN_TICK
  let hi = MAX_TICK
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2)
    if (getSqrtPriceAtTick(mid) <= sqrtPriceX96) lo = mid
    else hi = mid - 1
  }
  return lo
}
