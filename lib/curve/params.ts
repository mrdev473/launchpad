/**
 * Curve launch parameters shared by browser and server. Values mirror
 * Raydium's defaults (pump.fun convention) and the decisions in PLAN.md.
 */

/** Public platform id (a pubkey, safe to ship to the browser). */
export const LAUNCHLAB_PLATFORM_ID =
  process.env.NEXT_PUBLIC_LAUNCHLAB_PLATFORM_ID ?? "";

export const CURVE_TOKEN_DECIMALS = 6;
export const CURVE_QUOTE_DECIMALS = 9; // SOL

/** 1,000,000,000 tokens. */
export const CURVE_SUPPLY = 1_000_000_000n * 10n ** BigInt(CURVE_TOKEN_DECIMALS);
/** 793.1M sold on the curve, the rest seeds the graduated pool. */
export const CURVE_TOTAL_SELL = 793_100_000n * 10n ** BigInt(CURVE_TOKEN_DECIMALS);
/** Graduation target in SOL (DECISION-6). */
export const CURVE_GRADUATION_SOL = Number(
  process.env.NEXT_PUBLIC_LAUNCHLAB_GRADUATION_SOL ?? 85
);
export const CURVE_TOTAL_FUND_RAISING = BigInt(
  Math.round(CURVE_GRADUATION_SOL * 1e9)
);

/** Default slippage for the trade widget, in bps. */
export const DEFAULT_SLIPPAGE_BPS = 500;
