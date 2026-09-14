/**
 * Helpers for the fee jobs when a coin's quote asset is a token (USDC,
 * xStocks, memes) instead of SOL: read an ATA balance, and build a transfer
 * that creates the receiver's ATA when needed (idempotent, so re-runs are safe).
 */

import { Connection, PublicKey, Transaction, TransactionInstruction } from "@solana/web3.js";
import {
  createAssociatedTokenAccountIdempotentInstruction,
  createTransferCheckedInstruction,
  getAssociatedTokenAddressSync,
  TOKEN_2022_PROGRAM_ID,
  TOKEN_PROGRAM_ID,
} from "@solana/spl-token";
import { QUOTE_ASSETS, SOL_MINT, type QuoteAsset } from "@/lib/quotes/list";

/** Every quote a coin can be paired with other than SOL. */
export const TOKEN_QUOTES: QuoteAsset[] = QUOTE_ASSETS.filter((q) => q.enabled && q.mint !== SOL_MINT);

export function programOf(q: Pick<QuoteAsset, "program">): PublicKey {
  return q.program === "token2022" ? TOKEN_2022_PROGRAM_ID : TOKEN_PROGRAM_ID;
}

export function ataOf(q: QuoteAsset, owner: PublicKey): PublicKey {
  return getAssociatedTokenAddressSync(new PublicKey(q.mint), owner, true, programOf(q));
}

/** Raw balance of `owner`'s ATA for the quote (0 when the account does not exist). */
export async function quoteBalance(connection: Connection, q: QuoteAsset, owner: PublicKey): Promise<bigint> {
  return connection
    .getTokenAccountBalance(ataOf(q, owner))
    .then((b) => BigInt(b.value.amount))
    .catch(() => 0n);
}

/** Instructions moving `amount` raw units of the quote from `from` to `to`, creating `to`'s ATA if missing. */
export function transferQuoteIxs(q: QuoteAsset, from: PublicKey, to: PublicKey, amount: bigint, payer = from): TransactionInstruction[] {
  const mint = new PublicKey(q.mint);
  const program = programOf(q);
  const src = getAssociatedTokenAddressSync(mint, from, true, program);
  const dst = getAssociatedTokenAddressSync(mint, to, true, program);
  return [
    createAssociatedTokenAccountIdempotentInstruction(payer, dst, to, mint, program),
    createTransferCheckedInstruction(src, mint, dst, from, amount, q.decimals, [], program),
  ];
}

export async function transferQuoteTx(connection: Connection, q: QuoteAsset, from: PublicKey, to: PublicKey, amount: bigint): Promise<Transaction> {
  const { blockhash } = await connection.getLatestBlockhash("confirmed");
  return new Transaction({ feePayer: from, recentBlockhash: blockhash }).add(...transferQuoteIxs(q, from, to, amount));
}

export function uiOf(q: Pick<QuoteAsset, "decimals">, raw: bigint): number {
  return Number(raw) / 10 ** q.decimals;
}
