import { Connection, PublicKey } from "@solana/web3.js";

/**
 * Priority fee so the transaction actually lands when Solana is busy — without
 * one, validators skip it and the blockhash expires ("block height exceeded").
 * Uses the 75th percentile of recent fees paid for the accounts involved,
 * clamped so it never costs more than ~0.001 SOL at the given unit limit.
 */
const MIN_MICRO_LAMPORTS = 100_000;
const MAX_MICRO_LAMPORTS = 3_000_000;

export async function priorityFee(
  connection: Connection,
  units: number,
  accounts: PublicKey[] = []
) {
  let microLamports = MIN_MICRO_LAMPORTS;
  try {
    const recent = await connection.getRecentPrioritizationFees({
      lockedWritableAccounts: accounts,
    });
    const fees = recent
      .map((f) => f.prioritizationFee)
      .filter((f) => f > 0)
      .sort((a, b) => a - b);
    if (fees.length) {
      const p75 = fees[Math.floor(fees.length * 0.75)];
      microLamports = Math.min(
        MAX_MICRO_LAMPORTS,
        Math.max(MIN_MICRO_LAMPORTS, Math.ceil(p75 * 1.2))
      );
    }
  } catch {
    // RPC without this method: fall back to the floor fee.
  }
  return { units, microLamports };
}
