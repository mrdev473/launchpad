/**
 * AI-generation credits, keyed by wallet address, in Postgres (`credits` and
 * `credit_deposits`).
 *
 * Deposits are verified on-chain before crediting: the transaction must be a
 * successful transfer of the exact deposit amount to the fee wallet, signed
 * by the claiming wallet, and carry the CREDITS_MEMO marker (so unrelated
 * historic transfers — e.g. launch fees — can never be claimed). The deposit
 * signature is the primary key of `credit_deposits`, so a signature can only
 * ever be claimed once, even under concurrent requests.
 *
 * Balance changes are single atomic UPDATEs, so spending and refunding can
 * never over- or under-count under concurrency.
 */

import { and, count, eq, gte, sql, sum } from "drizzle-orm";
import { LAMPORTS_PER_SOL, PublicKey } from "@solana/web3.js";
import { type Network } from "@/lib/network";
import { serverConnection } from "@/lib/server-rpc";
import { getDb, schema } from "@/lib/db/client";
import {
  CREDITS_MEMO,
  CREDITS_PER_DEPOSIT,
  DEPOSIT_SOL,
  MEMO_PROGRAM_ID,
} from "@/lib/credits-config";

/** The site runs on one fixed network (env-configured), and money must never
 *  trust a client-supplied network — devnet SOL is free. */
export const CREDITS_NETWORK: Network =
  process.env.NEXT_PUBLIC_NETWORK === "devnet" ? "devnet" : "mainnet-beta";

export async function getCreditBalance(wallet: string): Promise<number> {
  const [row] = await getDb()
    .select({ credits: schema.credits.credits })
    .from(schema.credits)
    .where(eq(schema.credits.wallet, wallet))
    .limit(1);
  return row?.credits ?? 0;
}

export interface CreditsSummary {
  wallets: number;
  /** Outstanding (unspent) credits across all wallets — future AI-spend liability. */
  totalCredits: number;
  /** Lifetime claimed deposits; × DEPOSIT_SOL = lifetime bundle revenue in SOL. */
  totalDeposits: number;
}

/** Aggregate view for the /admin dashboard. */
export async function getCreditsSummary(): Promise<CreditsSummary> {
  const db = getDb();
  const [[balances], [deposits]] = await Promise.all([
    db
      .select({ wallets: count(), totalCredits: sum(schema.credits.credits) })
      .from(schema.credits),
    db.select({ totalDeposits: count() }).from(schema.creditDeposits),
  ]);
  return {
    wallets: balances.wallets,
    totalCredits: Number(balances.totalCredits ?? 0),
    totalDeposits: deposits.totalDeposits,
  };
}

/** Take one credit. Returns the remaining balance, or null when the wallet
 *  has none (nothing is spent in that case). */
export async function spendCredit(wallet: string): Promise<number | null> {
  const [row] = await getDb()
    .update(schema.credits)
    .set({
      credits: sql`${schema.credits.credits} - 1`,
      updatedAt: new Date(),
    })
    .where(and(eq(schema.credits.wallet, wallet), gte(schema.credits.credits, 1)))
    .returning({ credits: schema.credits.credits });
  return row ? row.credits : null;
}

/** Give a credit back (generation failed after it was taken). */
export async function refundCredit(wallet: string): Promise<void> {
  await getDb()
    .update(schema.credits)
    .set({
      credits: sql`${schema.credits.credits} + 1`,
      updatedAt: new Date(),
    })
    .where(eq(schema.credits.wallet, wallet));
}

export type ClaimResult =
  | { ok: true; credits: number }
  | { ok: false; status: number; error: string };

/**
 * Verify a deposit transaction on-chain and credit the wallet.
 * The RPC read is retried briefly: a just-confirmed transaction can take a
 * few seconds to become queryable.
 */
export async function claimDeposit(
  wallet: string,
  signature: string
): Promise<ClaimResult> {
  const feeWallet = process.env.NEXT_PUBLIC_FEE_WALLET;
  if (!feeWallet) {
    return { ok: false, status: 503, error: "Deposits are not configured" };
  }

  let walletKey: PublicKey;
  let feeWalletKey: PublicKey;
  try {
    walletKey = new PublicKey(wallet);
    feeWalletKey = new PublicKey(feeWallet);
  } catch {
    return { ok: false, status: 400, error: "Invalid address" };
  }

  const db = getDb();
  const [existing] = await db
    .select({ signature: schema.creditDeposits.signature })
    .from(schema.creditDeposits)
    .where(eq(schema.creditDeposits.signature, signature))
    .limit(1);
  if (existing) {
    return { ok: false, status: 409, error: "Deposit already claimed" };
  }

  // RPC nodes can lag noticeably behind confirmation for transaction
  // lookups, so this polls patiently (~15s worst case; route allows 30).
  const connection = serverConnection(CREDITS_NETWORK);
  let tx = null;
  for (let attempt = 0; attempt < 6 && !tx; attempt++) {
    if (attempt > 0) await new Promise((r) => setTimeout(r, 3000));
    try {
      tx = await connection.getParsedTransaction(signature, {
        commitment: "confirmed",
        maxSupportedTransactionVersion: 0,
      });
    } catch {
      // RPC hiccup — retry.
    }
  }
  if (!tx) {
    return {
      ok: false,
      status: 422,
      error: "Transaction not found — try again in a few seconds",
    };
  }
  if (tx.meta?.err) {
    return { ok: false, status: 422, error: "Transaction failed on-chain" };
  }

  const keys = tx.transaction.message.accountKeys;

  // The claiming wallet must be the fee payer (first signer).
  if (!keys[0]?.signer || !keys[0].pubkey.equals(walletKey)) {
    return { ok: false, status: 422, error: "Deposit not signed by wallet" };
  }

  // The marker memo must be present — see CREDITS_MEMO doc comment.
  const memoOk = tx.transaction.message.instructions.some(
    (ix) =>
      ix.programId.toBase58() === MEMO_PROGRAM_ID &&
      "parsed" in ix &&
      ix.parsed === CREDITS_MEMO
  );
  if (!memoOk) {
    return { ok: false, status: 422, error: "Not a credits deposit" };
  }

  // The fee wallet must have received the full deposit amount.
  const lamports = Math.round(DEPOSIT_SOL * LAMPORTS_PER_SOL);
  const feeIndex = keys.findIndex((k) => k.pubkey.equals(feeWalletKey));
  const received =
    feeIndex >= 0 && tx.meta
      ? tx.meta.postBalances[feeIndex] - tx.meta.preBalances[feeIndex]
      : 0;
  if (received < lamports) {
    return { ok: false, status: 422, error: "Deposit amount too low" };
  }

  // Record the deposit and credit the wallet atomically. The signature's
  // primary key makes a concurrent double-claim fail here instead of
  // crediting twice.
  try {
    return await db.transaction(async (trx) => {
      await trx.insert(schema.creditDeposits).values({
        signature,
        wallet,
        lamports: BigInt(received),
      });
      const [row] = await trx
        .insert(schema.credits)
        .values({ wallet, credits: CREDITS_PER_DEPOSIT })
        .onConflictDoUpdate({
          target: schema.credits.wallet,
          set: {
            credits: sql`${schema.credits.credits} + ${CREDITS_PER_DEPOSIT}`,
            updatedAt: new Date(),
          },
        })
        .returning({ credits: schema.credits.credits });
      return { ok: true as const, credits: row.credits };
    });
  } catch (err) {
    if (isUniqueViolation(err)) {
      return { ok: false, status: 409, error: "Deposit already claimed" };
    }
    throw err;
  }
}

function isUniqueViolation(err: unknown): boolean {
  // node-postgres surfaces the SQLSTATE on `code`; Drizzle wraps it in `cause`.
  const e = err as { code?: string; cause?: { code?: string } } | null;
  return e?.code === "23505" || e?.cause?.code === "23505";
}
