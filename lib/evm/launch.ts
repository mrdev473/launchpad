/**
 * Robinhood launch plan + calldata. Defaults are chosen in code so the wizard
 * stays as simple as the Solana one: fixed supply, everything into a
 * tokens-only Uniswap v4 position at a starting market cap, LP fee to the
 * creator, position locked for ten years, optional first buy in the same tx.
 */

import type { Hex } from "viem";
import { memeLauncherAbi } from "./abi";
import { onChainMetadata } from "./metadata";
import { firstBuyMinOut, planSingleSidedLiquidity, simulateFirstBuy, spacingForFee, type SingleSidedPlan } from "./math";

export const EVM_DECIMALS = 18;
/** 1,000,000,000 tokens. */
export const EVM_SUPPLY = 1_000_000_000n * 10n ** BigInt(EVM_DECIMALS);
/** LP fee the creator's position earns on every swap: 1% (pips, 1e6 = 100%). */
export const EVM_LP_FEE = 10_000;
export const EVM_TICK_SPACING = spacingForFee(EVM_LP_FEE);
/** Starting fully diluted valuation (wei) — the price the first buyer pays. */
export const EVM_STARTING_FDV_WEI = 10n ** 18n; // 1 ETH
/** Liquidity lock: ten years (the launcher's maximum). */
export const EVM_LOCK_SECONDS = 3650 * 86_400;
export const DEADLINE_SECONDS = 20 * 60;
export const MAX_FIRST_BUY_WEI = 10n * 10n ** 18n;

export interface EvmLaunchInput {
  name: string;
  symbol: string;
  description: string;
  website: string;
  twitter: string;
  /** https logo URL (Pinata gateway) — written on-chain. */
  logoUrl: string;
  /** Creator's first buy, wei (0n = none). */
  firstBuyWei: bigint;
  salt: Hex;
  /** Current quote() from the launcher — caps so the tx reverts if the fee changed. */
  creationFeeWei: bigint;
  liquidityFeeWei: bigint;
}

export interface EvmLaunchPlan {
  plan: SingleSidedPlan;
  firstBuyTokens: bigint;
  firstBuyMinOut: bigint;
  /** Total wei the wallet sends (fees + first buy). */
  value: bigint;
  /** Human numbers for the preview. */
  startingMcapEth: number;
  firstBuyPct: number;
}

export function planEvmLaunch(firstBuyWei: bigint, creationFeeWei: bigint, liquidityFeeWei: bigint): EvmLaunchPlan {
  const plan = planSingleSidedLiquidity({ tokenAmount: EVM_SUPPLY, totalSupply: EVM_SUPPLY, fdvWei: EVM_STARTING_FDV_WEI, tickSpacing: EVM_TICK_SPACING });
  let firstBuyTokens = 0n;
  let minOut = 0n;
  if (firstBuyWei > 0n) {
    if (firstBuyWei > MAX_FIRST_BUY_WEI) throw new RangeError("The first buy can be at most 10 ETH.");
    const r = simulateFirstBuy({ sqrtPriceX96: plan.sqrtPriceX96, tickLower: plan.tickLower, tickUpper: plan.tickUpper, liquidity: plan.liquidity, fee: EVM_LP_FEE, ethIn: firstBuyWei });
    if (r.ethUsed < firstBuyWei || r.tokensOut <= 0n) throw new RangeError("This first buy would empty the pool. Lower the amount.");
    firstBuyTokens = r.tokensOut;
    minOut = firstBuyMinOut(r.tokensOut);
  }
  return {
    plan,
    firstBuyTokens,
    firstBuyMinOut: minOut,
    value: creationFeeWei + liquidityFeeWei + firstBuyWei,
    startingMcapEth: Number(EVM_STARTING_FDV_WEI) / 1e18,
    firstBuyPct: Number((firstBuyTokens * 10_000n) / EVM_SUPPLY) / 100,
  };
}

/** The single `writeContract` call for a Robinhood launch. */
export function buildEvmLaunchCall(input: EvmLaunchInput) {
  const p = planEvmLaunch(input.firstBuyWei, input.creationFeeWei, input.liquidityFeeWei);
  const tokenParams = {
    name: input.name.trim(),
    symbol: input.symbol.trim().toUpperCase(),
    decimals: EVM_DECIMALS,
    totalSupply: EVM_SUPPLY,
    ...onChainMetadata({ logoUri: input.logoUrl, description: input.description, website: input.website, twitter: input.twitter }),
  } as const;
  const liquidityParams = {
    ethAmount: 0n,
    tokenAmount: EVM_SUPPLY,
    fee: EVM_LP_FEE,
    tickSpacing: EVM_TICK_SPACING,
    expectedSqrtPriceX96: p.plan.sqrtPriceX96,
    deadline: BigInt(Math.floor(Date.now() / 1000) + DEADLINE_SECONDS),
    lockDuration: EVM_LOCK_SECONDS,
    firstBuyEth: input.firstBuyWei,
    firstBuyMinOut: p.firstBuyMinOut,
  } as const;
  return {
    abi: memeLauncherAbi,
    functionName: "launch" as const,
    args: [tokenParams, liquidityParams, input.salt, { maxCreationFee: input.creationFeeWei, maxLiquidityFee: input.liquidityFeeWei }] as const,
    value: p.value,
    plan: p,
  };
}

/** Human-friendly wallet error classification (ported from the launcher app). */
export function classifyEvmError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  const m = raw.toLowerCase();
  if (/user rejected|user denied|rejected the request|cancel/.test(m)) return "You cancelled the transaction in your wallet.";
  if (/insufficient funds|exceeds the balance|insufficient balance/.test(m)) return "Not enough ETH on Robinhood Chain for this launch.";
  if (/paused/.test(m)) return "Robinhood launches are paused right now. Please try again later.";
  if (/feeabovecap|fee above/.test(m)) return "The launch fee changed. Refresh and try again.";
  if (/deadline/.test(m)) return "The launch quote expired. Please try again.";
  if (/firstbuytoosmall/.test(m)) return "Your first buy would get fewer tokens than expected. Try again or lower the amount.";
  if (/poolalreadyinitialized|already initialized/.test(m)) return "Someone already created this pool. Try again to get a new token address.";
  if (/chain|network|switch/.test(m)) return "Please switch your wallet to Robinhood Chain and try again.";
  if (/revert|execution reverted/.test(m)) return "The transaction would fail. Please try again.";
  return raw.slice(0, 200) || "Something went wrong. Please try again.";
}
