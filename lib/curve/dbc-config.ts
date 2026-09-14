/**
 * Meteora Dynamic Bonding Curve (DBC) partner config for one quote asset.
 *
 * Economics mirror the SOL curve as closely as DBC allows:
 *   trading fee 1.00% of every buy/sell, of which Meteora keeps 20% (0.20%),
 *   the creator gets ~0.25% and CoinFast (the "partner") ~0.55%;
 *   graduation into a DAMM v2 pool whose LP is permanently locked, fee
 *   rights split 2:1 platform:creator (same ratio as the SOL side);
 *   start / graduation market caps equal to the SOL curve in USD terms,
 *   expressed in the quote asset at config-creation time.
 * One config per quote mint (DBC ties the quote mint to the config).
 */

import {
  ActivationType,
  BaseFeeMode,
  CollectFeeMode,
  MigrationFeeOption,
  MigrationOption,
  TokenAuthorityOption,
  TokenDecimal,
  TokenType,
  buildCurveWithMarketCap,
  type ConfigParameters,
} from "@meteora-ag/dynamic-bonding-curve-sdk";

/** USD market caps of the SOL curve: ~28 SOL at start, ~412 SOL at graduation (SOL ≈ $100). */
export const START_MCAP_USD = 2_800;
export const GRADUATION_MCAP_USD = 41_000;
/** Trading fee on every buy and sell, in bps. */
export const DBC_TRADING_FEE_BPS = 100;
/** Share of the (post-protocol) trading fee that goes to the creator: 31% of 0.8% ≈ 0.25%. */
export const DBC_CREATOR_FEE_PERCENT = 31;
export const DBC_SUPPLY = 1_000_000_000;

export interface QuoteConfigInput {
  /** Quote token decimals (DBC supports 6–9). */
  quoteDecimals: number;
  /** USD price of one quote token right now (used once, at config creation). */
  quoteUsd: number;
}

export function toTokenDecimal(d: number): TokenDecimal {
  const map: Record<number, TokenDecimal> = { 6: TokenDecimal.SIX, 7: TokenDecimal.SEVEN, 8: TokenDecimal.EIGHT, 9: TokenDecimal.NINE };
  const v = map[d];
  if (v === undefined) throw new Error(`DBC quote tokens need 6–9 decimals (got ${d})`);
  return v;
}

/** Curve + fee parameters for `createConfig`, denominated in the quote asset. */
export function buildQuoteConfig(input: QuoteConfigInput): ConfigParameters {
  if (!(input.quoteUsd > 0)) throw new Error("quoteUsd must be positive");
  const initialMarketCap = START_MCAP_USD / input.quoteUsd;
  const migrationMarketCap = GRADUATION_MCAP_USD / input.quoteUsd;
  return buildCurveWithMarketCap({
    token: {
      tokenType: TokenType.SPLToken,
      tokenBaseDecimal: TokenDecimal.SIX,
      tokenQuoteDecimal: toTokenDecimal(input.quoteDecimals),
      tokenAuthorityOption: TokenAuthorityOption.Immutable,
      totalTokenSupply: DBC_SUPPLY,
      leftover: 0,
    },
    fee: {
      baseFeeParams: {
        baseFeeMode: BaseFeeMode.FeeSchedulerLinear,
        feeSchedulerParam: { startingFeeBps: DBC_TRADING_FEE_BPS, endingFeeBps: DBC_TRADING_FEE_BPS, numberOfPeriod: 0, totalDuration: 0 },
      },
      dynamicFeeEnabled: false,
      collectFeeMode: CollectFeeMode.QuoteToken,
      creatorTradingFeePercentage: DBC_CREATOR_FEE_PERCENT,
      poolCreationFee: 0,
      enableFirstSwapWithMinFee: false,
    },
    migration: {
      migrationOption: MigrationOption.MET_DAMM_V2,
      // LP fee of the graduated pool: 0.25%, like the Raydium pool on the SOL side.
      migrationFeeOption: MigrationFeeOption.FixedBps25,
      migrationFee: { feePercentage: 0, creatorFeePercentage: 0 },
    },
    liquidityDistribution: {
      partnerPermanentLockedLiquidityPercentage: 67,
      partnerLiquidityPercentage: 0,
      creatorPermanentLockedLiquidityPercentage: 33,
      creatorLiquidityPercentage: 0,
    },
    lockedVesting: { totalLockedVestingAmount: 0, numberOfVestingPeriod: 0, cliffUnlockAmount: 0, totalVestingDuration: 0, cliffDurationFromMigrationTime: 0 },
    activationType: ActivationType.Slot,
    initialMarketCap,
    migrationMarketCap,
  });
}
