import { describe, expect, it } from "vitest";
import { PublicKey } from "@solana/web3.js";
import { decodeLockState, lpFeeToRaw, splitFee } from "../lib/jobs/harvest-lp";

describe("harvest-lp", () => {
  it("decodes a LockedCpLiquidityState account", () => {
    const d = Buffer.alloc(256);
    Buffer.from("190aeec5cfea4916", "hex").copy(d, 0);
    d.writeBigUInt64LE(15_993_830n, 8);
    d.writeBigUInt64LE(127_965n, 16);
    d.writeBigUInt64LE(1n, 24);
    const pool = new PublicKey("GDrptvA4CHZupawFrtEvoyGKmQybMLyaadGAcLN2Kh4r");
    const nft = new PublicKey("2s5PqckSsdBGxuatSEYZUWVad2otx1ouQTNZuWAPuN93");
    pool.toBuffer().copy(d, 64);
    nft.toBuffer().copy(d, 96);
    const s = decodeLockState(d)!;
    expect(s.lockedLp).toBe(15_993_830n);
    expect(s.claimedLp).toBe(127_965n);
    expect(s.poolId).toBe(pool.toBase58());
    expect(s.feeNftMint).toBe(nft.toBase58());
    expect(decodeLockState(Buffer.alloc(256))).toBeNull();
  });
  it("splits creator / treasury and folds creator dust into the treasury", () => {
    expect(splitFee(1_000_000_000n, 3333)).toEqual({ creator: 333_300_000n, treasury: 666_700_000n });
    expect(splitFee(100_000n, 3333)).toEqual({ creator: 0n, treasury: 100_000n }); // creator part 0.00003 SOL < minimum
    expect(splitFee(1_000_000_000n, 0)).toEqual({ creator: 0n, treasury: 1_000_000_000n });
    expect(splitFee(0n, 3333)).toEqual({ creator: 0n, treasury: 0n });
  });
  it("asks for 99% of the API's claimable LP so the program never rejects it", () => {
    expect(lpFeeToRaw(0.00004715, 9)).toBe(46_678n);
    expect(lpFeeToRaw(0, 9)).toBe(0n);
    expect(lpFeeToRaw(Number.NaN, 9)).toBe(0n);
  });
});
