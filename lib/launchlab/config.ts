/**
 * LaunchLab platform configuration — the numbers that decide what CoinBlast
 * earns on every curve trade, derived from env so the scripts, the jobs and
 * the UI fee breakdown all agree.
 *
 * Fee model (decided 2026-09-13): the trader pays 1.00% per curve trade =
 *   0.25% Raydium protocol fee  (GlobalConfig.tradeFeeRate, not ours)
 * + 0.50% CoinBlast             (PlatformConfig.feeRate,        LAUNCHLAB_PLATFORM_FEE_BPS)
 * + 0.25% creator               (PlatformConfig.creatorFeeRate, LAUNCHLAB_CREATOR_FEE_BPS)
 * Raydium's 0.25% is additive on top of whatever the two env values are.
 *
 * On-chain rates are expressed against a 1_000_000 denominator, so
 * 1 bp = 100 units. This module is pure (no SDK, no RPC) so it is unit-testable.
 */

import type { Network } from "@/lib/network";

/** LaunchLab program ids (verified against the SDK constants in tests). */
export const LAUNCHLAB_PROGRAM_ID: Record<Network, string> = {
  "mainnet-beta": "LanMV9sAd7wArD4vJFi2qDdfnVhFxYSUg6eADduJ3uj",
  devnet: "DRay6fNdQ5J82H7xV6uq2aV3mNrUZ1J4PgSKsWgptcm6",
};

/** Raydium's protocol fee on the curve, fixed in the GlobalConfig (0.25%). */
export const RAYDIUM_PROTOCOL_FEE_BPS = 25;

/** Program-enforced caps (PlatformConfig docs): platform ≤ 5%, creator ≤ 0.5%. */
export const MAX_PLATFORM_FEE_BPS = 500;
export const MAX_CREATOR_FEE_BPS = 50;

/** Rates are out of 1_000_000; one basis point is 100 units. */
export const RATE_DENOMINATOR = 1_000_000;
export const UNITS_PER_BP = RATE_DENOMINATOR / 10_000;

export const MAX_NAME_BYTES = 64;
export const MAX_URL_BYTES = 256;

export interface PlatformFeeConfig {
  platformFeeBps: number;
  creatorFeeBps: number;
  /** Trader-facing total including Raydium's protocol fee. */
  totalFeeBps: number;
  /** On-chain units (÷1e6). */
  feeRate: number;
  creatorFeeRate: number;
}

export interface PlatformLpConfig {
  /** Share of graduated-pool LP fee rights kept by the platform (locked LP NFT). */
  platformScale: number;
  /** Must be 0 since the 2026-08-17 program upgrade. */
  creatorScale: number;
  /** Share of LP burned at graduation (fee rights burned with it). */
  burnScale: number;
}

export interface PlatformBranding {
  name: string;
  web: string;
  img: string;
}

export interface PlatformConfigInput {
  network: Network;
  fees: PlatformFeeConfig;
  lp: PlatformLpConfig;
  branding: PlatformBranding;
  programId: string;
}

type Env = Record<string, string | undefined>;

function intEnv(env: Env, key: string, fallback: number): number {
  const raw = env[key];
  if (raw === undefined || raw.trim() === "") return fallback;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 0) {
    throw new Error(`${key} must be a non-negative integer, got "${raw}"`);
  }
  return n;
}

export function bpsToRate(bps: number): number {
  return bps * UNITS_PER_BP;
}

export function rateToBps(rate: number | bigint): number {
  return Number(rate) / UNITS_PER_BP;
}

/** Fee config from env with the decided defaults (50 / 25 bps). */
export function feeConfigFromEnv(env: Env = process.env): PlatformFeeConfig {
  const platformFeeBps = intEnv(env, "LAUNCHLAB_PLATFORM_FEE_BPS", 50);
  const creatorFeeBps = intEnv(env, "LAUNCHLAB_CREATOR_FEE_BPS", 25);
  if (platformFeeBps > MAX_PLATFORM_FEE_BPS) {
    throw new Error(
      `LAUNCHLAB_PLATFORM_FEE_BPS=${platformFeeBps} exceeds the program cap of ${MAX_PLATFORM_FEE_BPS} bps`
    );
  }
  if (creatorFeeBps > MAX_CREATOR_FEE_BPS) {
    throw new Error(
      `LAUNCHLAB_CREATOR_FEE_BPS=${creatorFeeBps} exceeds the program cap of ${MAX_CREATOR_FEE_BPS} bps`
    );
  }
  return {
    platformFeeBps,
    creatorFeeBps,
    totalFeeBps: RAYDIUM_PROTOCOL_FEE_BPS + platformFeeBps + creatorFeeBps,
    feeRate: bpsToRate(platformFeeBps),
    creatorFeeRate: bpsToRate(creatorFeeBps),
  };
}

/**
 * LP split at graduation. Default: 100% of the locked-LP fee rights to the
 * platform, nothing burned (DECISION-4 in PLAN.md; LP principal is locked
 * either way). LAUNCHLAB_LP_BURN_PCT (0–100) burns that share instead.
 */
export function lpConfigFromEnv(env: Env = process.env): PlatformLpConfig {
  const burnPct = intEnv(env, "LAUNCHLAB_LP_BURN_PCT", 0);
  if (burnPct > 100) throw new Error("LAUNCHLAB_LP_BURN_PCT must be 0–100");
  const burnScale = (burnPct * RATE_DENOMINATOR) / 100;
  return {
    platformScale: RATE_DENOMINATOR - burnScale,
    creatorScale: 0,
    burnScale,
  };
}

export function brandingFromEnv(env: Env = process.env): PlatformBranding {
  const branding = {
    name: env.LAUNCHLAB_PLATFORM_NAME?.trim() || "CoinBlast",
    web: env.LAUNCHLAB_PLATFORM_WEB?.trim() || "https://coinblast.fun",
    img: env.LAUNCHLAB_PLATFORM_IMG?.trim() || "https://coinblast.fun/icon.svg",
  };
  if (Buffer.byteLength(branding.name) > MAX_NAME_BYTES) {
    throw new Error(`platform name exceeds ${MAX_NAME_BYTES} bytes`);
  }
  for (const key of ["web", "img"] as const) {
    if (Buffer.byteLength(branding[key]) > MAX_URL_BYTES) {
      throw new Error(`platform ${key} exceeds ${MAX_URL_BYTES} bytes`);
    }
  }
  return branding;
}

export function platformConfigFromEnv(
  network: Network,
  env: Env = process.env
): PlatformConfigInput {
  const lp = lpConfigFromEnv(env);
  const sum = lp.platformScale + lp.creatorScale + lp.burnScale;
  if (sum !== RATE_DENOMINATOR) {
    throw new Error(`LP scales must sum to ${RATE_DENOMINATOR}, got ${sum}`);
  }
  return {
    network,
    fees: feeConfigFromEnv(env),
    lp,
    branding: brandingFromEnv(env),
    programId: LAUNCHLAB_PROGRAM_ID[network],
  };
}

/** Env-var suffix for per-network values, e.g. LAUNCHLAB_PLATFORM_ID_DEVNET. */
export function envSuffix(network: Network): "DEVNET" | "MAINNET" {
  return network === "devnet" ? "DEVNET" : "MAINNET";
}

/** Human summary of a fee config, used by the scripts and admin. */
export function describeFees(f: PlatformFeeConfig): string {
  const pct = (bps: number) => `${(bps / 100).toFixed(2)}%`;
  return (
    `${pct(RAYDIUM_PROTOCOL_FEE_BPS)} Raydium + ${pct(f.platformFeeBps)} platform` +
    ` + ${pct(f.creatorFeeBps)} creator = ${pct(f.totalFeeBps)} per trade`
  );
}
