/**
 * Creator payouts (every 6 hours).
 *
 * For server-side launches the on-chain creator is our launcher wallet, so
 * LaunchLab accrues every coin's 0.25% creator fee into ONE vault owned by
 * the launcher (per quote mint). This job:
 *   1. claims that vault (claimCreatorFee) and unwraps the WSOL;
 *   2. attributes the claimed amount to coins pro-rata from their trades in
 *      the window since the last run (0.25% of each trade's quote amount);
 *   3. pays each coin's creator in one batched transfer, carrying anything
 *      under the minimum to the next run (creator_balances).
 * Everything is recorded in creator_payouts; the window end in job_state.
 *
 * Coins paired with a token (USDC, xStocks, memes) accrue into a separate
 * launcher vault per quote. Those are claimed the same way and creators are
 * paid in that token (their token account is created for them). Amounts too
 * small to be worth a transfer stay in the launcher's token account and are
 * redistributed with the next window.
 */

import { randomUUID } from "crypto";
import { and, eq } from "drizzle-orm";
import {
  Keypair,
  LAMPORTS_PER_SOL,
  PublicKey,
  SystemProgram,
  Transaction,
} from "@solana/web3.js";
import {
  createCloseAccountInstruction,
  getAssociatedTokenAddressSync,
  TOKEN_PROGRAM_ID,
} from "@solana/spl-token";
import { getDb, schema } from "@/lib/db/client";
import { LAUNCHLAB_PROGRAM_ID } from "@/lib/launchlab/config";
import type { Network } from "@/lib/network";
import { serverConnection } from "@/lib/server-rpc";
import { loadServerKeypair } from "@/lib/server/keys";
import { signSendConfirmServer } from "@/lib/server/send";
import { fetchSolPriceUsd, type TradeRow } from "@/lib/token-data";
import { fetchQuotePricesUsd } from "@/lib/quotes/price";
import { programOf, quoteBalance, TOKEN_QUOTES, transferQuoteIxs, uiOf } from "@/lib/jobs/quote-tokens";
import type { QuoteAsset } from "@/lib/quotes/list";

const WSOL = new PublicKey("So11111111111111111111111111111111111111112");
const RAYDIUM_HISTORY = "https://launch-history-v1.raydium.io";
const NETWORK: Network = process.env.NEXT_PUBLIC_NETWORK === "devnet" ? "devnet" : "mainnet-beta";
const STATE_KEY = "creator-payouts:window-end";

export const MIN_CLAIM_LAMPORTS = 20_000_000n; // 0.02 SOL
export const MIN_PAYOUT_LAMPORTS = 1_000_000n; // 0.001 SOL
/** Creator fee rate as stored on-chain (÷1e6). */
export const CREATOR_FEE_RATE = BigInt(Number(process.env.LAUNCHLAB_CREATOR_FEE_BPS ?? 25) * 100);
/** Transfers per transaction (well under the size limit). */
const BATCH = 8;

/** Token-quoted vaults: claim from this USD value, pay creators from this USD value. */
export const MIN_TOKEN_CLAIM_USD = 2;
export const MIN_TOKEN_PAYOUT_USD = 0.5;

/** Creator-fee raw quote units attributable to a set of trades (pure). */
export function attributeFees(trades: TradeRow[], rate = CREATOR_FEE_RATE, decimals = 9): bigint {
  let total = 0n;
  for (const t of trades) {
    const quote = BigInt(Math.round((Number(t.amountB) || 0) * 10 ** decimals));
    if (quote > 0n) total += (quote * rate) / 1_000_000n;
  }
  return total;
}

/** Split `claimed` across coins pro-rata to their attributed fees (pure). */
export function allocate(claimed: bigint, shares: Map<string, bigint>): Map<string, bigint> {
  const out = new Map<string, bigint>();
  const total = [...shares.values()].reduce((s, v) => s + v, 0n);
  if (claimed <= 0n || total <= 0n) return out;
  let assigned = 0n;
  const entries = [...shares.entries()].filter(([, v]) => v > 0n);
  entries.forEach(([k, v], i) => {
    const part = i === entries.length - 1 ? claimed - assigned : (claimed * v) / total;
    out.set(k, part);
    assigned += part;
  });
  return out;
}

async function tradesSince(poolId: string, sinceSec: number, untilSec: number): Promise<TradeRow[]> {
  const all: TradeRow[] = [];
  let next: string | undefined;
  for (let page = 0; page < 30; page++) {
    const res = await fetch(`${RAYDIUM_HISTORY}/trade?poolId=${poolId}&limit=100${next ? `&nextPageKey=${next}` : ""}`, { cache: "no-store" });
    if (!res.ok) break;
    const data = (await res.json()) as { data?: { rows?: TradeRow[]; nextPageKey?: string } };
    const rows = data.data?.rows ?? [];
    all.push(...rows);
    next = data.data?.nextPageKey;
    if (!rows.length || !next || rows[rows.length - 1].blockTime < sinceSec) break;
  }
  return all.filter((t) => t.blockTime > sinceSec && t.blockTime <= untilSec && (t.side === "buy" || t.side === "sell"));
}

export interface TokenPayout {
  symbol: string;
  claimed: number;
  claimSig: string | null;
  paidCreators: number;
  paid: number;
  paidUsd: number;
  sigs: string[];
}

export interface PayoutStats {
  vaultBefore: number;
  claimed: number;
  claimSig: string | null;
  attributedCoins: number;
  paidCreators: number;
  paid: number;
  carried: number;
  sigs: string[];
  /** Token-quoted vaults handled this run. */
  tokens: TokenPayout[];
  ms: number;
}

type Coin = { mint: string; poolId: string | null; creator: string; quoteMint: string | null };

/** Claim one token-quoted creator vault and pay the creators of coins on that quote, in kind. */
async function payTokenQuote(
  q: QuoteAsset,
  usd: number,
  coins: Coin[],
  ctx: { connection: ReturnType<typeof serverConnection>; launcher: Keypair; program: PublicKey; sinceSec: number; untilSec: number }
): Promise<TokenPayout | null> {
  const { connection, launcher, program, sinceSec, untilSec } = ctx;
  const { getPdaCreatorVault, Raydium, TxVersion } = await import("@raydium-io/raydium-sdk-v2");
  const db = getDb();
  const mint = new PublicKey(q.mint);
  const vaultRaw = await connection.getTokenAccountBalance(getPdaCreatorVault(program, launcher.publicKey, mint).publicKey).then((b) => BigInt(b.value.amount)).catch(() => 0n);
  const mine = coins.filter((c) => c.quoteMint === q.mint && c.poolId);
  if (!mine.length) return null;

  let claimSig: string | null = null;
  if (vaultRaw > 0n && uiOf(q, vaultRaw) * usd >= MIN_TOKEN_CLAIM_USD) {
    const raydium = await Raydium.load({ connection, owner: launcher, cluster: NETWORK === "devnet" ? "devnet" : "mainnet", disableFeatureCheck: true, disableLoadToken: true, blockhashCommitment: "confirmed" });
    const { transaction } = await raydium.launchpad.claimCreatorFee({ programId: program, mintB: mint, mintBProgram: programOf(q), txVersion: TxVersion.V0 });
    claimSig = await signSendConfirmServer(connection, transaction, [launcher]);
    await db.insert(schema.feeClaims).values({
      id: randomUUID(), source: "creator_curve", network: NETWORK, wallet: launcher.publicKey.toBase58(), quoteMint: q.mint,
      amount: vaultRaw, amountUsd: uiOf(q, vaultRaw) * usd, signature: claimSig,
    });
  }

  // Everything in the launcher's token account is owed to creators (this claim + earlier dust).
  const pool = await quoteBalance(connection, q, launcher.publicKey);
  if (pool <= 0n) return { symbol: q.symbol, claimed: uiOf(q, vaultRaw), claimSig, paidCreators: 0, paid: 0, paidUsd: 0, sigs: [] };

  const shares = new Map<string, bigint>();
  for (const c of mine) {
    const trades = await tradesSince(c.poolId!, sinceSec, untilSec).catch(() => []);
    const fee = attributeFees(trades, CREATOR_FEE_RATE, q.decimals);
    if (fee > 0n) shares.set(c.mint, fee);
  }
  const perCoin = allocate(pool, shares);
  const perCreator = new Map<string, { amount: bigint; mints: string[] }>();
  for (const c of mine) {
    const amt = perCoin.get(c.mint) ?? 0n;
    if (amt <= 0n) continue;
    const e = perCreator.get(c.creator) ?? { amount: 0n, mints: [] };
    e.amount += amt;
    e.mints.push(c.mint);
    perCreator.set(c.creator, e);
  }
  const payable = [...perCreator.entries()].filter(([, e]) => uiOf(q, e.amount) * usd >= MIN_TOKEN_PAYOUT_USD);
  const sigs: string[] = [];
  let paid = 0n;
  const PER_TX = 4; // two instructions per creator (create ATA + transfer)
  for (let i = 0; i < payable.length; i += PER_TX) {
    const chunk = payable.slice(i, i + PER_TX);
    const { blockhash } = await connection.getLatestBlockhash("confirmed");
    const tx = new Transaction({ feePayer: launcher.publicKey, recentBlockhash: blockhash });
    for (const [creator, e] of chunk) tx.add(...transferQuoteIxs(q, launcher.publicKey, new PublicKey(creator), e.amount));
    const sig = await signSendConfirmServer(connection, tx, [launcher]);
    sigs.push(sig);
    for (const [creator, e] of chunk) {
      paid += e.amount;
      for (const m of e.mints) {
        const share = perCoin.get(m) ?? 0n;
        await db.insert(schema.creatorPayouts).values({
          id: randomUUID(), network: NETWORK, creator, mint: m, amount: share, amountUsd: uiOf(q, share) * usd,
          signature: sig, periodStart: new Date(sinceSec * 1000), periodEnd: new Date(untilSec * 1000),
        });
      }
    }
  }
  return { symbol: q.symbol, claimed: uiOf(q, vaultRaw), claimSig, paidCreators: payable.length, paid: uiOf(q, paid), paidUsd: uiOf(q, paid) * usd, sigs };
}

export async function payCreators(): Promise<PayoutStats> {
  const started = Date.now();
  const db = getDb();
  const runId = randomUUID();
  await db.insert(schema.jobRuns).values({ id: runId, job: "creator-payouts" });
  try {
    const launcher: Keypair = loadServerKeypair("LAUNCHER", NETWORK);
    const connection = serverConnection(NETWORK);
    const { getPdaCreatorVault, Raydium, TxVersion } = await import("@raydium-io/raydium-sdk-v2");
    const program = new PublicKey(LAUNCHLAB_PROGRAM_ID[NETWORK]);
    const vault = getPdaCreatorVault(program, launcher.publicKey, WSOL).publicKey;
    const vaultLamports = BigInt(await connection.getTokenAccountBalance(vault).then((b) => b.value.amount).catch(() => "0"));
    const solUsd = await fetchSolPriceUsd().catch(() => 0);

    // Window: since the last successful run (or the first coin) until now.
    const [state] = await db.select().from(schema.jobState).where(eq(schema.jobState.key, STATE_KEY)).limit(1);
    const untilSec = Math.floor(Date.now() / 1000);
    const sinceSec = state ? Number(state.value) : 0;

    // ── 1. Claim ───────────────────────────────────────────────────────────
    let claimSig: string | null = null;
    let claimed = 0n;
    if (vaultLamports >= MIN_CLAIM_LAMPORTS) {
      const raydium = await Raydium.load({ connection, owner: launcher, cluster: NETWORK === "devnet" ? "devnet" : "mainnet", disableFeatureCheck: true, disableLoadToken: true, blockhashCommitment: "confirmed" });
      const { transaction } = await raydium.launchpad.claimCreatorFee({ programId: program, mintB: WSOL, txVersion: TxVersion.V0 });
      claimSig = await signSendConfirmServer(connection, transaction, [launcher]);
      const wsolAta = getAssociatedTokenAddressSync(WSOL, launcher.publicKey, false, TOKEN_PROGRAM_ID);
      if (await connection.getAccountInfo(wsolAta)) {
        const { blockhash } = await connection.getLatestBlockhash("confirmed");
        const unwrap = new Transaction({ feePayer: launcher.publicKey, recentBlockhash: blockhash }).add(
          createCloseAccountInstruction(wsolAta, launcher.publicKey, launcher.publicKey, [], TOKEN_PROGRAM_ID)
        );
        await signSendConfirmServer(connection, unwrap, [launcher]);
      }
      // Pay out exactly what the vault held (a balance delta would also count
      // reclaimed token-account rent and overpay from the launcher's float).
      claimed = vaultLamports;
      await db.insert(schema.feeClaims).values({
        id: randomUUID(), source: "creator_curve", network: NETWORK, wallet: launcher.publicKey.toBase58(), quoteMint: WSOL.toBase58(),
        amount: vaultLamports, amountUsd: (Number(vaultLamports) / LAMPORTS_PER_SOL) * solUsd, signature: claimSig,
      });
    }

    // ── 2. Attribute per coin (only coins the launcher created) ────────────
    const allCoins: Coin[] = await db
      .select({ mint: schema.tokens.mint, poolId: schema.tokens.poolId, creator: schema.tokens.creator, quoteMint: schema.tokens.quoteMint })
      .from(schema.tokens)
      .where(and(eq(schema.tokens.kind, "curve"), eq(schema.tokens.onchainCreator, launcher.publicKey.toBase58())));
    const coins = allCoins.filter((c) => !c.quoteMint || c.quoteMint === WSOL.toBase58());
    const shares = new Map<string, bigint>();
    if (claimed > 0n) {
      for (const c of coins) {
        if (!c.poolId) continue;
        const trades = await tradesSince(c.poolId, sinceSec, untilSec).catch(() => []);
        const fee = attributeFees(trades);
        if (fee > 0n) shares.set(c.mint, fee);
      }
    }
    const perCoin = allocate(claimed, shares);

    // ── 3. Pay creators (batched), carry dust ──────────────────────────────
    const perCreator = new Map<string, { amount: bigint; mints: string[] }>();
    for (const c of coins) {
      const amt = perCoin.get(c.mint) ?? 0n;
      if (amt <= 0n) continue;
      const e = perCreator.get(c.creator) ?? { amount: 0n, mints: [] };
      e.amount += amt;
      e.mints.push(c.mint);
      perCreator.set(c.creator, e);
    }
    // Add carried balances.
    const balances = await db.select().from(schema.creatorBalances);
    for (const b of balances) {
      if (b.accrued <= 0n) continue;
      const e = perCreator.get(b.creator) ?? { amount: 0n, mints: [] };
      e.amount += b.accrued;
      perCreator.set(b.creator, e);
    }

    const payable = [...perCreator.entries()].filter(([, e]) => e.amount >= MIN_PAYOUT_LAMPORTS);
    const carry = [...perCreator.entries()].filter(([, e]) => e.amount > 0n && e.amount < MIN_PAYOUT_LAMPORTS);
    const sigs: string[] = [];
    let paid = 0n;
    for (let i = 0; i < payable.length; i += BATCH) {
      const chunk = payable.slice(i, i + BATCH);
      const { blockhash } = await connection.getLatestBlockhash("confirmed");
      const tx = new Transaction({ feePayer: launcher.publicKey, recentBlockhash: blockhash });
      for (const [creator, e] of chunk) {
        tx.add(SystemProgram.transfer({ fromPubkey: launcher.publicKey, toPubkey: new PublicKey(creator), lamports: e.amount }));
      }
      const sig = await signSendConfirmServer(connection, tx, [launcher]);
      sigs.push(sig);
      for (const [creator, e] of chunk) {
        paid += e.amount;
        for (const mint of e.mints.length ? e.mints : ["carried"]) {
          const share = e.mints.length ? (perCoin.get(mint) ?? 0n) : e.amount;
          await db.insert(schema.creatorPayouts).values({
            id: randomUUID(), network: NETWORK, creator, mint, amount: share, amountUsd: (Number(share) / LAMPORTS_PER_SOL) * solUsd,
            signature: sig, periodStart: new Date(sinceSec * 1000), periodEnd: new Date(untilSec * 1000),
          });
        }
        await db.insert(schema.creatorBalances).values({ creator, accrued: 0n }).onConflictDoUpdate({ target: schema.creatorBalances.creator, set: { accrued: 0n, updatedAt: new Date() } });
      }
    }
    let carried = 0n;
    for (const [creator, e] of carry) {
      carried += e.amount;
      await db.insert(schema.creatorBalances).values({ creator, accrued: e.amount }).onConflictDoUpdate({ target: schema.creatorBalances.creator, set: { accrued: e.amount, updatedAt: new Date() } });
    }
    // ── 4. Token-quoted coins: same thing per quote, paid in kind ──────────
    const tokens: TokenPayout[] = [];
    const tokenQuotes = TOKEN_QUOTES.filter((q) => allCoins.some((c) => c.quoteMint === q.mint));
    if (tokenQuotes.length) {
      const prices = await fetchQuotePricesUsd(tokenQuotes.map((q) => q.mint)).catch(() => ({}) as Record<string, number>);
      for (const q of tokenQuotes) {
        try {
          const r = await payTokenQuote(q, prices[q.mint] ?? 0, allCoins, { connection, launcher, program, sinceSec, untilSec });
          if (r) tokens.push(r);
        } catch (e) {
          console.error(`creator payout in ${q.symbol} failed`, e);
        }
      }
    }
    await db.insert(schema.jobState).values({ key: STATE_KEY, value: String(untilSec) }).onConflictDoUpdate({ target: schema.jobState.key, set: { value: String(untilSec), updatedAt: new Date() } });

    const stats: PayoutStats = {
      vaultBefore: Number(vaultLamports) / LAMPORTS_PER_SOL,
      claimed: Number(claimed) / LAMPORTS_PER_SOL,
      claimSig,
      attributedCoins: shares.size,
      paidCreators: payable.length,
      paid: Number(paid) / LAMPORTS_PER_SOL,
      carried: Number(carried) / LAMPORTS_PER_SOL,
      sigs,
      tokens,
      ms: Date.now() - started,
    };
    await db.update(schema.jobRuns).set({ finishedAt: new Date(), ok: true, stats: JSON.stringify(stats) }).where(eq(schema.jobRuns.id, runId));
    return stats;
  } catch (e) {
    await db.update(schema.jobRuns).set({ finishedAt: new Date(), ok: false, error: String(e instanceof Error ? e.message : e).slice(0, 500) }).where(eq(schema.jobRuns.id, runId));
    throw e;
  }
}
