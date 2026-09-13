import { describe, expect, it } from "vitest";
import {
  LAUNCHLAB_PROGRAM_ID,
  RATE_DENOMINATOR,
  bpsToRate,
  brandingFromEnv,
  describeFees,
  feeConfigFromEnv,
  lpConfigFromEnv,
  platformConfigFromEnv,
  rateToBps,
} from "../lib/launchlab/config";

describe("LaunchLab platform config", () => {
  it("defaults to the decided split: 0.25% Raydium + 0.50% platform + 0.25% creator", () => {
    const f = feeConfigFromEnv({});
    expect(f).toMatchObject({
      platformFeeBps: 50,
      creatorFeeBps: 25,
      totalFeeBps: 100,
      feeRate: 5_000,
      creatorFeeRate: 2_500,
    });
    expect(describeFees(f)).toBe(
      "0.25% Raydium + 0.50% platform + 0.25% creator = 1.00% per trade"
    );
  });

  it("converts bps to the on-chain 1e6 denominator and back", () => {
    expect(bpsToRate(50)).toBe(5_000);
    expect(bpsToRate(500)).toBe(50_000);
    expect(rateToBps(2_500)).toBe(25);
    expect(rateToBps(5_000n)).toBe(50);
  });

  it("enforces the program caps (5% platform, 0.5% creator)", () => {
    expect(() => feeConfigFromEnv({ LAUNCHLAB_PLATFORM_FEE_BPS: "501" })).toThrow(/cap/);
    expect(() => feeConfigFromEnv({ LAUNCHLAB_CREATOR_FEE_BPS: "51" })).toThrow(/cap/);
    expect(feeConfigFromEnv({ LAUNCHLAB_PLATFORM_FEE_BPS: "500", LAUNCHLAB_CREATOR_FEE_BPS: "50" }).totalFeeBps).toBe(575);
  });

  it("rejects malformed numbers", () => {
    expect(() => feeConfigFromEnv({ LAUNCHLAB_PLATFORM_FEE_BPS: "0.5" })).toThrow(/integer/);
    expect(() => feeConfigFromEnv({ LAUNCHLAB_CREATOR_FEE_BPS: "-1" })).toThrow(/integer/);
    expect(feeConfigFromEnv({ LAUNCHLAB_PLATFORM_FEE_BPS: "" }).platformFeeBps).toBe(50);
  });

  it("LP split defaults to 100% platform / 0 creator / 0 burn and always sums to 1e6", () => {
    expect(lpConfigFromEnv({})).toEqual({ platformScale: 1_000_000, creatorScale: 0, burnScale: 0 });
    const burned = lpConfigFromEnv({ LAUNCHLAB_LP_BURN_PCT: "20" });
    expect(burned).toEqual({ platformScale: 800_000, creatorScale: 0, burnScale: 200_000 });
    expect(burned.platformScale + burned.creatorScale + burned.burnScale).toBe(RATE_DENOMINATOR);
    expect(() => lpConfigFromEnv({ LAUNCHLAB_LP_BURN_PCT: "101" })).toThrow();
  });

  it("branding falls back to CoinBlast and enforces byte limits", () => {
    expect(brandingFromEnv({})).toEqual({
      name: "CoinBlast",
      web: "https://coinblast.fun",
      img: "https://coinblast.fun/icon.svg",
    });
    expect(() => brandingFromEnv({ LAUNCHLAB_PLATFORM_NAME: "x".repeat(65) })).toThrow(/64 bytes/);
    expect(() => brandingFromEnv({ LAUNCHLAB_PLATFORM_WEB: "https://" + "y".repeat(260) })).toThrow(/256 bytes/);
  });

  it("picks the program id per network", () => {
    expect(platformConfigFromEnv("devnet", {}).programId).toBe(LAUNCHLAB_PROGRAM_ID.devnet);
    expect(platformConfigFromEnv("mainnet-beta", {}).programId).toBe(LAUNCHLAB_PROGRAM_ID["mainnet-beta"]);
  });

  it("program ids match the Raydium SDK constants", async () => {
    const sdk = await import("@raydium-io/raydium-sdk-v2");
    expect(sdk.LAUNCHPAD_PROGRAM.toBase58()).toBe(LAUNCHLAB_PROGRAM_ID["mainnet-beta"]);
    expect(sdk.DEVNET_PROGRAM_ID.LAUNCHPAD_PROGRAM.toBase58()).toBe(LAUNCHLAB_PROGRAM_ID.devnet);
  });
});
