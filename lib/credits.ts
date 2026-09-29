/**
 * AI-generation credits, keyed by wallet address. Same zero-database pattern
 * as the launch registry: one JSON object in Vercel Blob (local file in dev).
 *
 * Deposits are verified on-chain before crediting: the transaction must be a
 * successful transfer of the exact deposit amount to the fee wallet, signed
 * by the claiming wallet, and carry the CREDITS_MEMO marker (so unrelated
 * historic transfers — e.g. launch fees — can never be claimed). Each
 * signature is stored and can only be claimed once.
 *
 * Known limitation: read-modify-write on one blob is racy under heavy
 * concurrency; worst case a credit is over- or under-counted by one. Fine at
 * current scale — revisit if generation volume grows.
 */

import { mkdir, readFile, writeFile } from "fs/promises";
import path from "path";
import { LAMPORTS_PER_SOL, PublicKey } from "@solana/web3.js";
import { type Network } from "@/lib/network";
import { serverConnection } from "@/lib/server-rpc";
import {
  CREDITS_MEMO,
  CREDITS_PER_DEPOSIT,
  DEPOSIT_SOL,
  MEMO_PROGRAM_ID,
} from "@/lib/credits-config";

interface CreditEntry {
  credits: number;
  /** Claimed deposit signatures — replay protection. */
  deposits: string[];
}

type CreditsStore = Record<string, CreditEntry>;

const LOCAL_PATH = path.join(process.cwd(), ".uploads", "credits.json");
const BLOB_PATH = "credits/credits.json";

/** The site runs on one fixed network (env-configured), and money must never
 *  trust a client-supplied network — devnet SOL is free. */
export const CREDITS_NETWORK: Network =
  process.env.NEXT_PUBLIC_NETWORK === "devnet" ? "devnet" : "mainnet-beta";

async function readStore(): Promise<CreditsStore> {
  try {
    if (process.env.BLOB_READ_WRITE_TOKEN) {
      const { list } = await import("@vercel/blob");
      const { blobs } = await list({ prefix: BLOB_PATH, limit: 1 });
      if (!blobs.length) return {};
      const res = await fetch(blobs[0].url, { cache: "no-store" });
      return (await res.json()) as CreditsStore;
    }
    return JSON.parse(await readFile(LOCAL_PATH, "utf8")) as CreditsStore;
  } catch {
    return {};
  }
}

async function writeStore(store: CreditsStore): Promise<void> {
  const json = JSON.stringify(store);
  if (process.env.BLOB_READ_WRITE_TOKEN) {
    const { put } = await import("@vercel/blob");
    await put(BLOB_PATH, json, {
      access: "public",
      contentType: "application/json",
      addRandomSuffix: false,
      allowOverwrite: true,
    });
    return;
  }
  await mkdir(path.dirname(LOCAL_PATH), { recursive: true });
  await writeFile(LOCAL_PATH, json);
}

export async function getCreditBalance(wallet: string): Promise<number> {
  const store = await readStore();
  return store[wallet]?.credits ?? 0;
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
  const store = await readStore();
  const entries = Object.values(store);
  return {
    wallets: entries.length,
    totalCredits: entries.reduce((sum, e) => sum + e.credits, 0),
    totalDeposits: entries.reduce((sum, e) => sum + e.deposits.length, 0),
  };
}

/** Take one credit. Returns the remaining balance, or null when the wallet
 *  has none (nothing is spent in that case). */
export async function spendCredit(wallet: string): Promise<number | null> {
  const store = await readStore();
  const entry = store[wallet];
  if (!entry || entry.credits < 1) return null;
  entry.credits -= 1;
  await writeStore(store);
  return entry.credits;
}

/** Give a credit back (generation failed after it was taken). */
export async function refundCredit(wallet: string): Promise<void> {
  const store = await readStore();
  const entry = store[wallet];
  if (!entry) return;
  entry.credits += 1;
  await writeStore(store);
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

  const store = await readStore();
  if (Object.values(store).some((e) => e.deposits.includes(signature))) {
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

  const entry = (store[wallet] ??= { credits: 0, deposits: [] });
  entry.credits += CREDITS_PER_DEPOSIT;
  entry.deposits.push(signature);
  await writeStore(store);
  return { ok: true, credits: entry.credits };
}
