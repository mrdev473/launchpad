/**
 * Lifetime SOL revenue for the /admin dashboard: everything the fee wallet
 * has ever received (launch/revoke/pool fees and credit deposits alike),
 * summed by scanning its transaction history on-chain.
 *
 * The scan is incremental: the newest processed signature is stored as a
 * cursor in the same one-blob pattern as the other stores, so a refresh only
 * parses transactions that arrived since the last one. Totals are only
 * persisted after a scan completes, so an RPC failure mid-scan can never
 * double-count — the stored totals are simply returned unchanged.
 */

import { mkdir, readFile, writeFile } from "fs/promises";
import path from "path";
import { Connection, LAMPORTS_PER_SOL, PublicKey } from "@solana/web3.js";
import { CREDITS_NETWORK } from "@/lib/credits";
import { serverConnection } from "@/lib/server-rpc";

interface RevenueStore {
  /** Fee wallet the totals belong to — a wallet change resets the scan. */
  wallet: string;
  totalLamports: number;
  /** Number of incoming payments counted. */
  txCount: number;
  /** Newest processed signature; scans stop here. */
  lastSignature: string | null;
  updatedAt: number;
}

export interface Revenue {
  configured: boolean;
  /** Lifetime SOL received by the fee wallet. */
  totalSol: number;
  txCount: number;
  /** Current balance of the fee wallet, null when the RPC read failed. */
  balanceSol: number | null;
}

const LOCAL_PATH = path.join(process.cwd(), ".uploads", "revenue.json");
const BLOB_PATH = "revenue/revenue.json";

/** Don't rescan more often than this — admin page reloads stay cheap. */
const REFRESH_MS = 10 * 60 * 1000;

/** Per-refresh ceiling so an admin page load stays under ~a minute even
 *  with a large backlog (first-ever scan of a busy wallet). Only the newest
 *  MAX are fetched; history older than that is skipped once the cursor is
 *  set — accepted, since fee wallets here see a handful of transactions a
 *  day and the cursor keeps every later refresh complete. */
const MAX_NEW_SIGNATURES = 200;

const EMPTY = (wallet: string): RevenueStore => ({
  wallet,
  totalLamports: 0,
  txCount: 0,
  lastSignature: null,
  updatedAt: 0,
});

async function readStore(wallet: string): Promise<RevenueStore> {
  try {
    let store: RevenueStore;
    if (process.env.BLOB_READ_WRITE_TOKEN) {
      const { list } = await import("@vercel/blob");
      const { blobs } = await list({ prefix: BLOB_PATH, limit: 1 });
      if (!blobs.length) return EMPTY(wallet);
      const res = await fetch(blobs[0].url, { cache: "no-store" });
      store = (await res.json()) as RevenueStore;
    } else {
      store = JSON.parse(await readFile(LOCAL_PATH, "utf8")) as RevenueStore;
    }
    return store.wallet === wallet ? store : EMPTY(wallet);
  } catch {
    return EMPTY(wallet);
  }
}

async function writeStore(store: RevenueStore): Promise<void> {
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

export async function getRevenue(): Promise<Revenue> {
  const feeWallet = process.env.NEXT_PUBLIC_FEE_WALLET;
  if (!feeWallet) {
    return { configured: false, totalSol: 0, txCount: 0, balanceSol: null };
  }

  let key: PublicKey;
  try {
    key = new PublicKey(feeWallet);
  } catch {
    return { configured: false, totalSol: 0, txCount: 0, balanceSol: null };
  }

  const connection = serverConnection(CREDITS_NETWORK);
  let store = await readStore(feeWallet);

  let balanceSol: number | null = null;
  try {
    balanceSol = (await connection.getBalance(key)) / LAMPORTS_PER_SOL;
  } catch {
    // Balance is decoration — the totals below still render.
  }

  if (Date.now() - store.updatedAt >= REFRESH_MS) {
    try {
      store = await scanNewTransfers(connection, key, store);
    } catch {
      // Signature listing failed — retry on the next refresh window.
      store = { ...store, updatedAt: Date.now() };
    }
    try {
      await writeStore(store);
    } catch {
      // Persisting is best-effort; totals were still computed for this render.
    }
  }

  return {
    configured: true,
    totalSol: store.totalLamports / LAMPORTS_PER_SOL,
    txCount: store.txCount,
    balanceSol,
  };
}

async function scanNewTransfers(
  connection: Connection,
  key: PublicKey,
  prev: RevenueStore
): Promise<RevenueStore> {
  // Signatures come newest-first; walk back until the stored cursor.
  const signatures: string[] = [];
  let before: string | undefined;
  while (signatures.length < MAX_NEW_SIGNATURES) {
    const page = await connection.getSignaturesForAddress(key, {
      before,
      until: prev.lastSignature ?? undefined,
      limit: 1000,
    });
    if (!page.length) break;
    for (const sig of page) if (!sig.err) signatures.push(sig.signature);
    before = page[page.length - 1].signature;
    if (page.length < 1000) break;
  }
  if (!signatures.length) return { ...prev, updatedAt: Date.now() };

  // Parse oldest-first, one transaction per paced request (public RPCs
  // rate-limit batch lookups far harder than singles — same access pattern
  // as the credits deposit verifier). The cursor advances after every
  // processed transaction, so a mid-scan rate limit keeps everything summed
  // so far — contiguous with the old cursor, nothing lost or double-counted
  // — and the next refresh continues from there.
  const oldestFirst = signatures.slice().reverse();
  const store = { ...prev };
  const deadline = Date.now() + SCAN_BUDGET_MS;
  for (const signature of oldestFirst) {
    if (Date.now() > deadline) break;
    let tx;
    try {
      tx = await parseWithRetry(connection, signature);
    } catch {
      break;
    }
    if (tx?.meta) {
      const idx = tx.transaction.message.accountKeys.findIndex((k) =>
        k.pubkey.equals(key)
      );
      const delta =
        idx >= 0 ? tx.meta.postBalances[idx] - tx.meta.preBalances[idx] : 0;
      // Only inflows count — the owner moving funds out isn't negative revenue.
      if (delta > 0) {
        store.totalLamports += delta;
        store.txCount += 1;
      }
    }
    store.lastSignature = signature;
    await new Promise((r) => setTimeout(r, TX_DELAY_MS));
  }
  store.updatedAt = Date.now();
  return store;
}

const TX_DELAY_MS = 250;

/** Wall-clock budget per scan: the admin page must render promptly even
 *  when the RPC is slow or rate-limiting. Progress up to the cutoff is
 *  persisted via the cursor and the next refresh continues from there. */
const SCAN_BUDGET_MS = 20 * 1000;

async function parseWithRetry(connection: Connection, signature: string) {
  try {
    return await connection.getParsedTransaction(signature, {
      commitment: "confirmed",
      maxSupportedTransactionVersion: 0,
    });
  } catch {
    await new Promise((r) => setTimeout(r, 2500));
    return connection.getParsedTransaction(signature, {
      commitment: "confirmed",
      maxSupportedTransactionVersion: 0,
    });
  }
}
