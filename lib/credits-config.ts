/** Shared client/server constants for the AI-generation credit system. */

/** Marker memo attached to deposit transactions so old, unrelated transfers
 *  to the fee wallet (e.g. launch fees) can never be claimed as credits. */
export const CREDITS_MEMO = "coinblast:credits:v1";

/** The SPL Memo program (well-known id, avoids an extra dependency). */
export const MEMO_PROGRAM_ID = "MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr";

export const DEPOSIT_SOL = Number(
  process.env.NEXT_PUBLIC_CREDITS_DEPOSIT_SOL ?? 0.1
);

export const CREDITS_PER_DEPOSIT = Number(
  process.env.NEXT_PUBLIC_CREDITS_PER_DEPOSIT ?? 25
);
