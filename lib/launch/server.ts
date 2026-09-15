/**
 * Server-side bonding-curve launch (the StonkFun pattern).
 *
 * Why: Phantom blocks the LaunchLab "create pool + first buy" transaction
 * from our domain ("this dApp could be malicious") but is fine with a plain
 * SOL transfer. So the user signs ONE payment to our launcher wallet, and the
 * launcher creates the pool (as the on-chain creator), executes the first
 * buy, and forwards the tokens to the user. Every step is persisted in the
 * `launches` table; failures before creation are refunded.
 *
 * The user's SOL is held by the launcher for a few seconds only. The on-chain
 * creator fee therefore accrues to the launcher; creator payouts are a job
 * (Phase 5), like StonkFun's "paid in batches".
 */

import { randomUUID } from "crypto";
import {
  Connection,
  Keypair,
  LAMPORTS_PER_SOL,
  PublicKey,
  SystemProgram,
  Transaction,
  TransactionInstruction,
} from "@solana/web3.js";
import {
  createAssociatedTokenAccountIdempotentInstruction,
  createCloseAccountInstruction,
  createTransferCheckedInstruction,
  getAccount,
  getAssociatedTokenAddressSync,
  TOKEN_PROGRAM_ID,
} from "@solana/spl-token";
import { and, eq } from "drizzle-orm";
import { LaunchLabProvider } from "@/lib/curve/launchlab";
import { progressBps, spotPrice, uiAmount } from "@/lib/curve/math";
import { CURVE_TOKEN_DECIMALS, DEFAULT_SLIPPAGE_BPS, LAUNCHLAB_PLATFORM_ID, graduationTargetRaw } from "@/lib/curve/params";
import { findQuote, SOL_MINT, SOL_QUOTE } from "@/lib/quotes/list";
import { fetchQuotePricesUsd } from "@/lib/quotes/price";
import { TOKEN_2022_PROGRAM_ID } from "@solana/spl-token";
import { getDb, schema } from "@/lib/db/client";
import type { Network } from "@/lib/network";
import { serverConnection } from "@/lib/server-rpc";
import { loadServerKeypair } from "@/lib/server/keys";
import { signSendConfirmServer } from "@/lib/server/send";
import { MEMO_PROGRAM_ID } from "@/lib/credits-config";
import { jupiterQuote, jupiterSwapTx } from "@/lib/trade/jupiter";
import { quoteBalance, transferQuoteIxs } from "@/lib/jobs/quote-tokens";

/** Rent + fees the launcher spends per launch: measured 0.0266 SOL on a
 *  real launch (mint, metadata, pool, vaults, token accounts) + margin. */
export const LAUNCH_RENT_LAMPORTS = 30_000_000n; // 0.03 SOL
/** Memo marker on the payment so unrelated transfers can never be claimed. */
export const LAUNCH_MEMO_PREFIX = "coinblast:launch:";
/** Max first buy per launch (keeps the launcher's exposure bounded). */
export const MAX_FIRST_BUY_LAMPORTS = 5n * BigInt(LAMPORTS_PER_SOL);

export const NETWORK: Network =
  process.env.NEXT_PUBLIC_NETWORK === "devnet" ? "devnet" : "mainnet-beta";

export interface PrepareInput {
  creator: string;
  name: string;
  symbol: string;
  uri: string;
  image: string;
  description?: string;
  website?: string;
  twitter?: string;
  telegram?: string;
  firstBuyLamports: bigint;
  /** Quote asset mint (SOL when omitted); must be an enabled quote. */
  quoteMint?: string;
}

export interface PrepareResult {
  id: string;
  costLamports: bigint;
  launcher: string;
  /** Base64 legacy transaction: one transfer + memo, single signer (the user). */
  paymentTxBase64: string;
}

function launcher(): Keypair {
  return loadServerKeypair("LAUNCHER", NETWORK);
}

function memoIx(text: string): TransactionInstruction {
  return new TransactionInstruction({
    programId: new PublicKey(MEMO_PROGRAM_ID),
    keys: [],
    data: Buffer.from(text, "utf8"),
  });
}

/** Step 1: record the launch and build the user's payment transaction. */
export async function prepareLaunch(input: PrepareInput): Promise<PrepareResult> {
  if (input.firstBuyLamports < 0n || input.firstBuyLamports > MAX_FIRST_BUY_LAMPORTS) {
    throw new Error(`first buy must be between 0 and ${Number(MAX_FIRST_BUY_LAMPORTS) / LAMPORTS_PER_SOL} SOL`);
  }
  const quote = findQuote(input.quoteMint ?? SOL_MINT);
  if (!quote || !quote.enabled) throw new Error("That paired asset is not available yet");
  const creator = new PublicKey(input.creator);
  const launcherKey = launcher().publicKey;
  const id = randomUUID();
  const cost = LAUNCH_RENT_LAMPORTS + input.firstBuyLamports;

  await getDb().insert(schema.launches).values({
    id,
    network: NETWORK,
    creator: input.creator,
    name: input.name,
    symbol: input.symbol,
    uri: input.uri,
    image: input.image,
    description: input.description ?? null,
    website: input.website ?? null,
    twitter: input.twitter ?? null,
    telegram: input.telegram ?? null,
    firstBuyLamports: input.firstBuyLamports,
    quoteMint: quote.mint,
    costLamports: cost,
    status: "awaiting_payment",
  });

  const connection = serverConnection(NETWORK);
  const { blockhash } = await connection.getLatestBlockhash("confirmed");
  const tx = new Transaction({ feePayer: creator, recentBlockhash: blockhash });
  tx.add(
    SystemProgram.transfer({ fromPubkey: creator, toPubkey: launcherKey, lamports: cost }),
    memoIx(LAUNCH_MEMO_PREFIX + id)
  );
  return {
    id,
    costLamports: cost,
    launcher: launcherKey.toBase58(),
    paymentTxBase64: tx.serialize({ requireAllSignatures: false }).toString("base64"),
  };
}

export type SubmitResult =
  | { ok: true; mint: string; poolId: string; createSig: string; transferSig: string | null }
  | { ok: false; status: number; error: string; refundSig?: string };

/** Poll for a just-confirmed transaction (RPC lookups lag confirmation). */
async function fetchParsedTx(connection: Connection, signature: string) {
  for (let attempt = 0; attempt < 8; attempt++) {
    if (attempt > 0) await new Promise((r) => setTimeout(r, 2500));
    try {
      const tx = await connection.getParsedTransaction(signature, {
        commitment: "confirmed",
        maxSupportedTransactionVersion: 0,
      });
      if (tx) return tx;
    } catch {
      /* retry */
    }
  }
  return null;
}

/** Step 2: verify the payment on-chain, then create the pool and hand over the tokens. */
export async function submitLaunch(id: string, signature: string): Promise<SubmitResult> {
  const db = getDb();
  const [row] = await db.select().from(schema.launches).where(eq(schema.launches.id, id)).limit(1);
  if (!row) return { ok: false, status: 404, error: "Unknown launch" };
  if (row.status === "done" && row.mint && row.poolId) {
    return { ok: true, mint: row.mint, poolId: row.poolId, createSig: row.createSig ?? "", transferSig: row.transferSig };
  }
  if (row.status !== "awaiting_payment") {
    return { ok: false, status: 409, error: `Launch is ${row.status}` };
  }
  if (!LAUNCHLAB_PLATFORM_ID) return { ok: false, status: 503, error: "Launchpad not configured" };

  const connection = serverConnection(NETWORK);
  const launcherKp = launcher();
  const creator = new PublicKey(row.creator);

  // ── Verify the payment ──────────────────────────────────────────────────
  const tx = await fetchParsedTx(connection, signature);
  if (!tx) return { ok: false, status: 422, error: "Payment not found yet — try again in a few seconds" };
  if (tx.meta?.err) return { ok: false, status: 422, error: "Payment transaction failed on-chain" };
  const keys = tx.transaction.message.accountKeys;
  if (!keys[0]?.signer || !keys[0].pubkey.equals(creator)) {
    return { ok: false, status: 422, error: "Payment not signed by the creator wallet" };
  }
  const memoOk = tx.transaction.message.instructions.some(
    (ix) => ix.programId.toBase58() === MEMO_PROGRAM_ID && "parsed" in ix && ix.parsed === LAUNCH_MEMO_PREFIX + id
  );
  if (!memoOk) return { ok: false, status: 422, error: "Payment is for a different launch" };
  const li = keys.findIndex((k) => k.pubkey.equals(launcherKp.publicKey));
  const received = li >= 0 && tx.meta ? BigInt(tx.meta.postBalances[li] - tx.meta.preBalances[li]) : 0n;
  if (received < row.costLamports) return { ok: false, status: 422, error: "Payment amount too low" };

  // Claim the payment signature atomically (unique column): a second submit
  // with the same signature can never launch twice.
  const claimed = await db
    .update(schema.launches)
    .set({ status: "paid", paymentSig: signature, updatedAt: new Date() })
    .where(and(eq(schema.launches.id, id), eq(schema.launches.status, "awaiting_payment")))
    .returning({ id: schema.launches.id })
    .catch(() => []);
  if (!claimed.length) return { ok: false, status: 409, error: "Payment already used" };

  // ── Create the pool (+ first buy) as the launcher ───────────────────────
  const provider = new LaunchLabProvider(NETWORK, LAUNCHLAB_PLATFORM_ID);
  const quote = findQuote(row.quoteMint ?? SOL_MINT) ?? SOL_QUOTE;
  let mint: PublicKey;
  let poolId: PublicKey;
  let createSig: string;
  /** Non-SOL pairs with a dev buy: the creator's SOL is swapped into the pair asset first (Jupiter); this is what came out. */
  let swappedQuote = 0n;
  let swapSig: string | null = null;
  try {
    await db.update(schema.launches).set({ status: "creating", updatedAt: new Date() }).where(eq(schema.launches.id, id));
    // Non-SOL quotes: the graduation target is the SOL curve's 85 SOL converted through USD, fixed now.
    let quoteArg: { mint: PublicKey; decimals: number; program: PublicKey } | undefined;
    let totalFundRaising: bigint | undefined;
    let firstBuyQuote = row.firstBuyLamports;
    if (quote.mint !== SOL_MINT) {
      const prices = await fetchQuotePricesUsd([SOL_MINT, quote.mint]);
      totalFundRaising = graduationTargetRaw({ decimals: quote.decimals, usd: prices[quote.mint] ?? 0 }, prices[SOL_MINT] ?? 0);
      quoteArg = { mint: new PublicKey(quote.mint), decimals: quote.decimals, program: quote.program === "token2022" ? TOKEN_2022_PROGRAM_ID : TOKEN_PROGRAM_ID };
      if (row.firstBuyLamports > 0n) {
        // "Your SOL is first swapped to AMC, then used to buy your coin at launch."
        const before = await quoteBalance(connection, quote, launcherKp.publicKey);
        const q = await jupiterQuote({ inputMint: SOL_MINT, outputMint: quote.mint, amount: row.firstBuyLamports, slippageBps: 100 });
        const swap = await jupiterSwapTx(q, launcherKp.publicKey.toBase58());
        swapSig = await signSendConfirmServer(connection, swap, [launcherKp]);
        const after = await quoteBalance(connection, quote, launcherKp.publicKey);
        swappedQuote = after > before ? after - before : BigInt(q.outAmount);
        firstBuyQuote = swappedQuote;
      }
    }
    const built = await provider.createPoolTx({
      connection,
      owner: launcherKp.publicKey,
      name: row.name,
      symbol: row.symbol,
      uri: row.uri,
      firstBuyQuote,
      slippageBps: DEFAULT_SLIPPAGE_BPS,
      quote: quoteArg,
      totalFundRaising,
    });
    mint = built.mint;
    poolId = built.poolId;
    createSig = "";
    for (let i = 0; i < built.transactions.length; i++) {
      const sig = await signSendConfirmServer(connection, built.transactions[i], [launcherKp, ...built.extraSigners[i]]);
      if (i === 0) createSig = sig;
    }
    await db
      .update(schema.launches)
      .set({ mint: mint.toBase58(), poolId: poolId.toBase58(), createSig, updatedAt: new Date() })
      .where(eq(schema.launches.id, id));
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    // Nothing was created: refund the payment minus network fees. If the
    // dev-buy SOL was already swapped into the pair asset, hand that over
    // instead (the SOL is gone) plus the unspent rent.
    let refundSig: string | undefined;
    try {
      const { blockhash } = await connection.getLatestBlockhash("confirmed");
      const refund = new Transaction({ feePayer: launcherKp.publicKey, recentBlockhash: blockhash });
      if (swappedQuote > 0n) {
        refund.add(
          ...transferQuoteIxs(quote, launcherKp.publicKey, creator, swappedQuote),
          SystemProgram.transfer({ fromPubkey: launcherKp.publicKey, toPubkey: creator, lamports: row.costLamports - row.firstBuyLamports - 10_000n })
        );
      } else {
        refund.add(SystemProgram.transfer({ fromPubkey: launcherKp.publicKey, toPubkey: creator, lamports: row.costLamports - 10_000n }));
      }
      refund.add(memoIx(`coinblast:refund:${id}`));
      refundSig = await signSendConfirmServer(connection, refund, [launcherKp]);
    } catch (re) {
      console.error("refund failed", id, re);
    }
    await db
      .update(schema.launches)
      .set({ status: refundSig ? "refunded" : "failed", error: message.slice(0, 500), refundSig: refundSig ?? null, updatedAt: new Date() })
      .where(eq(schema.launches.id, id));
    console.error("launch create failed", id, message);
    return { ok: false, status: 502, error: `Launch failed on-chain (${refundSig ? (swappedQuote > 0n ? `refunded in ${quote.symbol} + SOL` : "payment refunded") : "refund pending"}): ${message.slice(0, 160)}`, refundSig };
  }
  if (swapSig) await db.update(schema.launches).set({ error: null, updatedAt: new Date() }).where(eq(schema.launches.id, id));

  // ── Hand the first-buy tokens to the creator ────────────────────────────
  let transferSig: string | null = null;
  if (row.firstBuyLamports > 0n) {
    try {
      const launcherAta = getAssociatedTokenAddressSync(mint, launcherKp.publicKey, false, TOKEN_PROGRAM_ID);
      const creatorAta = getAssociatedTokenAddressSync(mint, creator, false, TOKEN_PROGRAM_ID);
      const acc = await getAccount(connection, launcherAta, "confirmed", TOKEN_PROGRAM_ID);
      if (acc.amount > 0n) {
        const { blockhash } = await connection.getLatestBlockhash("confirmed");
        const t = new Transaction({ feePayer: launcherKp.publicKey, recentBlockhash: blockhash }).add(
          createAssociatedTokenAccountIdempotentInstruction(launcherKp.publicKey, creatorAta, creator, mint, TOKEN_PROGRAM_ID),
          createTransferCheckedInstruction(launcherAta, mint, creatorAta, launcherKp.publicKey, acc.amount, CURVE_TOKEN_DECIMALS, [], TOKEN_PROGRAM_ID),
          // Reclaim the launcher's now-empty token account rent (~0.002 SOL).
          createCloseAccountInstruction(launcherAta, launcherKp.publicKey, launcherKp.publicKey, [], TOKEN_PROGRAM_ID)
        );
        transferSig = await signSendConfirmServer(connection, t, [launcherKp]);
      }
    } catch (e) {
      // The pool exists; the hand-over can be retried by the reconcile job.
      console.error("token hand-over failed", id, e);
      await db.update(schema.launches).set({ error: `hand-over failed: ${String(e).slice(0, 300)}`, updatedAt: new Date() }).where(eq(schema.launches.id, id));
    }
  }

  // ── Register the token ──────────────────────────────────────────────────
  await registerCurveToken({
    mint, poolId, createSig, creator: row.creator, onchainCreator: launcherKp.publicKey.toBase58(), name: row.name, symbol: row.symbol, image: row.image,
    description: row.description, website: row.website, twitter: row.twitter, telegram: row.telegram, quote,
  });
  await db
    .update(schema.launches)
    .set({ status: "done", transferSig, updatedAt: new Date() })
    .where(eq(schema.launches.id, id));

  return { ok: true, mint: mint.toBase58(), poolId: poolId.toBase58(), createSig, transferSig };
}

/** Insert the tokens row for a freshly created curve pool (idempotent by mint). */
export async function registerCurveToken(p: {
  mint: PublicKey;
  poolId: PublicKey;
  createSig: string;
  creator: string;
  onchainCreator: string;
  name: string;
  symbol: string;
  image: string;
  description?: string | null;
  website?: string | null;
  twitter?: string | null;
  telegram?: string | null;
  quote: { mint: string; decimals: number; symbol: string };
}): Promise<void> {
  const db = getDb();
  const connection = serverConnection(NETWORK);
  const provider = new LaunchLabProvider(NETWORK, LAUNCHLAB_PLATFORM_ID);
  const snap = await provider.readPool(connection, p.poolId).catch(() => null);
  await db
    .insert(schema.tokens)
    .values({
      mint: p.mint.toBase58(),
      kind: "curve",
      provider: "launchlab",
      network: NETWORK,
      creator: p.creator,
      onchainCreator: p.onchainCreator,
      name: p.name,
      symbol: p.symbol,
      image: p.image,
      description: p.description ?? null,
      supply: snap ? uiAmount(snap.state.supply, snap.state.decimalsA).toString() : "1000000000",
      decimals: CURVE_TOKEN_DECIMALS,
      website: p.website ?? null,
      twitter: p.twitter ?? null,
      telegram: p.telegram ?? null,
      createdAt: new Date(),
      poolId: p.poolId.toBase58(),
      quoteMint: p.quote.mint,
      quoteDecimals: p.quote.decimals,
      quoteSymbol: p.quote.symbol,
      status: "live",
      createdSig: p.createSig,
      virtualA: snap?.state.virtualA.toString(),
      virtualB: snap?.state.virtualB.toString(),
      realA: snap?.state.realA.toString(),
      realB: snap?.state.realB.toString(),
      priceQuote: snap ? spotPrice(snap.state) : null,
      raisedQuote: snap ? uiAmount(snap.state.realB, snap.state.decimalsB) : 0,
      progressBps: snap ? progressBps(snap.state) : 0,
      volume24hUsd: 0,
      trades24h: 0,
    })
    .onConflictDoNothing({ target: schema.tokens.mint });
}
