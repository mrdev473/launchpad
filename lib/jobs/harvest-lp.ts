/**
 * Graduation harvest (every 6 hours).
 *
 * When a coin graduates, Raydium's crank moves the liquidity into a CPMM pool
 * and locks the LP forever. The right to the pool's trading fees lives in a
 * "Fee Key" NFT that lands in our harvest wallet (PlatformConfig's
 * platformLockNftWallet). This job:
 *   1. finds every Fee Key NFT the harvest wallet holds and decodes its
 *      locked position (pool id, locked LP);
 *   2. links the CPMM pool to our token row (dex_pool_id, fee_key_nft);
 *   3. asks Raydium's position API what is claimable and skips dust;
 *   4. harvests (collect_cp_fees) — fees arrive as SOL plus the coin itself;
 *   5. splits both between the coin's creator (GRADUATED_CREATOR_SHARE_BPS,
 *      default 3333 = the same 1:2 creator:platform ratio as on the curve)
 *      and the treasury, recording fee_claims (cpmm_lp), creator_payouts and
 *      treasury_transfers. Every run is logged in job_runs.
 */

import { randomUUID } from "crypto";
import { eq, inArray } from "drizzle-orm";
import BN from "bn.js";
import {
  Connection,
  Keypair,
  LAMPORTS_PER_SOL,
  PublicKey,
  SystemProgram,
  Transaction,
} from "@solana/web3.js";
import {
  createAssociatedTokenAccountIdempotentInstruction,
  createTransferCheckedInstruction,
  getAssociatedTokenAddressSync,
  TOKEN_PROGRAM_ID,
  TOKEN_2022_PROGRAM_ID,
} from "@solana/spl-token";
import { getDb, schema } from "@/lib/db/client";
import { findQuote } from "@/lib/quotes/list";
import type { Network } from "@/lib/network";
import { serverConnection } from "@/lib/server-rpc";
import { loadServerKeypair } from "@/lib/server/keys";
import { signSendConfirmServer } from "@/lib/server/send";
import { fetchSolPriceUsd } from "@/lib/token-data";

const WSOL = "So11111111111111111111111111111111111111112";
const NETWORK: Network = process.env.NEXT_PUBLIC_NETWORK === "devnet" ? "devnet" : "mainnet-beta";
const POSITION_API = "https://dynamic-ipfs.raydium.io/lock/cpmm/position";

/** Anchor discriminator of the lock program's LockedCpLiquidityState. */
const LOCK_STATE_DISC = Buffer.from("190aeec5cfea4916", "hex");

/** Creator's share of harvested pool fees, in basis points. */
export const GRADUATED_CREATOR_SHARE_BPS = clampBps(Number(process.env.GRADUATED_CREATOR_SHARE_BPS ?? 3333));
/** Don't harvest positions worth less than this (fees would eat it). */
export const MIN_HARVEST_USD = Number(process.env.MIN_HARVEST_USD ?? 1);
/** Positions per run (each takes two transactions). */
const MAX_PER_RUN = 10;
/** Below this the creator's SOL share is folded into the treasury. */
const MIN_CREATOR_LAMPORTS = 100_000n;

function clampBps(n: number): number {
  if (!Number.isFinite(n)) return 3333;
  return Math.min(10_000, Math.max(0, Math.round(n)));
}

export interface LockState {
  lockedLp: bigint;
  claimedLp: bigint;
  unclaimedLp: bigint;
  poolId: string;
  feeNftMint: string;
  lockedOwner: string;
}

/** Decode a LockedCpLiquidityState account (verified against mainnet). */
export function decodeLockState(data: Uint8Array): LockState | null {
  const d = Buffer.from(data);
  if (d.length < 160 || !d.subarray(0, 8).equals(LOCK_STATE_DISC)) return null;
  const pub = (o: number) => new PublicKey(d.subarray(o, o + 32)).toBase58();
  return {
    lockedLp: d.readBigUInt64LE(8),
    claimedLp: d.readBigUInt64LE(16),
    unclaimedLp: d.readBigUInt64LE(24),
    poolId: pub(64),
    feeNftMint: pub(96),
    lockedOwner: pub(128),
  };
}

/** Creator / treasury split of a harvested amount (pure). */
export function splitFee(total: bigint, creatorBps: number, minCreator = MIN_CREATOR_LAMPORTS): { creator: bigint; treasury: bigint } {
  if (total <= 0n) return { creator: 0n, treasury: 0n };
  let creator = (total * BigInt(clampBps(creatorBps))) / 10_000n;
  if (creator < minCreator) creator = 0n;
  return { creator, treasury: total - creator };
}

/** LP-fee amount to pass to collect_cp_fees: the API figure with a 1% margin
 *  so we never ask for more than the program has accrued (pure). */
export function lpFeeToRaw(lpUi: number, decimals: number): bigint {
  if (!Number.isFinite(lpUi) || lpUi <= 0) return 0n;
  return BigInt(Math.floor(lpUi * 10 ** decimals * 0.99));
}

interface PositionApi {
  positionInfo?: { usdValue?: number; unclaimedFee?: { lp: number; amountA: number; amountB: number; usdValue: number } };
}

export interface HarvestedPosition {
  mint: string;
  poolId: string;
  nft: string;
  harvestSig: string;
  splitSig: string | null;
  /** The pair's quote asset (SOL, USDC, …). */
  quoteSymbol: string;
  /** Quote received (UI units of the quote asset). */
  sol: number;
  coin: number;
  creatorSol: number;
  creatorCoin: number;
  usd: number;
}

export interface HarvestStats {
  nfts: number;
  positions: number;
  linked: number;
  skipped: number;
  harvested: HarvestedPosition[];
  errors: string[];
  solUsd: number;
  harvestBalance: number;
  ms: number;
}

/** Fee Key NFTs in a wallet → their lock states (only the ones that decode). */
export async function findLockedPositions(connection: Connection, owner: PublicKey): Promise<{ nft: string; lockPda: string; state: LockState }[]> {
  const { getCpLockPda, LOCK_CPMM_PROGRAM } = await import("@raydium-io/raydium-sdk-v2");
  const nfts: string[] = [];
  for (const programId of [TOKEN_PROGRAM_ID, TOKEN_2022_PROGRAM_ID]) {
    const res = await connection.getParsedTokenAccountsByOwner(owner, { programId });
    for (const a of res.value) {
      const info = a.account.data.parsed?.info as { mint: string; tokenAmount: { amount: string; decimals: number } } | undefined;
      if (info && info.tokenAmount.amount === "1" && info.tokenAmount.decimals === 0) nfts.push(info.mint);
    }
  }
  const out: { nft: string; lockPda: string; state: LockState }[] = [];
  for (let i = 0; i < nfts.length; i += 100) {
    const chunk = nfts.slice(i, i + 100);
    const pdas = chunk.map((m) => getCpLockPda(LOCK_CPMM_PROGRAM, new PublicKey(m)).publicKey);
    const accs = await connection.getMultipleAccountsInfo(pdas);
    accs.forEach((acc, j) => {
      const state = acc ? decodeLockState(acc.data) : null;
      if (state && state.feeNftMint === chunk[j]) out.push({ nft: chunk[j], lockPda: pdas[j].toBase58(), state });
    });
  }
  return out;
}

async function tokenBalance(connection: Connection, ata: PublicKey): Promise<bigint> {
  const b = await connection.getTokenAccountBalance(ata).catch(() => null);
  return b ? BigInt(b.value.amount) : 0n;
}

export async function harvestLpFees(): Promise<HarvestStats> {
  const started = Date.now();
  const db = getDb();
  const runId = randomUUID();
  await db.insert(schema.jobRuns).values({ id: runId, job: "harvest-lp" });
  const stats: HarvestStats = { nfts: 0, positions: 0, linked: 0, skipped: 0, harvested: [], errors: [], solUsd: 0, harvestBalance: 0, ms: 0 };

  try {
    const treasury = process.env.TREASURY_WALLET || process.env.TREASURY_WALLET_MAINNET;
    if (!treasury) throw new Error("TREASURY_WALLET not set");
    const harvest: Keypair = loadServerKeypair("HARVEST", NETWORK);
    const connection = serverConnection(NETWORK);
    stats.solUsd = await fetchSolPriceUsd().catch(() => 0);

    const positions = await findLockedPositions(connection, harvest.publicKey);
    stats.nfts = positions.length;
    stats.positions = positions.length;
    if (!positions.length) return await finish();

    const { Raydium, TxVersion } = await import("@raydium-io/raydium-sdk-v2");
    const raydium = await Raydium.load({
      connection,
      owner: harvest,
      cluster: NETWORK === "devnet" ? "devnet" : "mainnet",
      disableFeatureCheck: true,
      disableLoadToken: true,
      blockhashCommitment: "confirmed",
    });

    let done = 0;
    for (const p of positions) {
      if (done >= MAX_PER_RUN) break;
      try {
        // ── Pool + coin ────────────────────────────────────────────────────
        const { poolInfo, poolKeys } = await raydium.cpmm.getPoolInfoFromRpc(p.state.poolId);
        // Our coin is whichever side we registered; otherwise the side that is
        // not SOL or a known quote asset. The other side is the pair's quote.
        const sides = [poolInfo.mintA, poolInfo.mintB];
        const rows = await db
          .select({ mint: schema.tokens.mint, creator: schema.tokens.creator, dexPoolId: schema.tokens.dexPoolId, graduatedAt: schema.tokens.graduatedAt, status: schema.tokens.status })
          .from(schema.tokens)
          .where(inArray(schema.tokens.mint, sides.map((m) => m.address)));
        const row = rows[0];
        const coinIsA = row ? row.mint === poolInfo.mintA.address : !(poolInfo.mintA.address === WSOL || Boolean(findQuote(poolInfo.mintA.address)));
        const coinInfo = coinIsA ? poolInfo.mintA : poolInfo.mintB;
        const quoteInfo = coinIsA ? poolInfo.mintB : poolInfo.mintA;
        const quoteIsSol = quoteInfo.address === WSOL;
        const quoteSymbol = quoteIsSol ? "SOL" : (findQuote(quoteInfo.address)?.symbol ?? quoteInfo.symbol ?? quoteInfo.address.slice(0, 4));
        const coinMint = new PublicKey(coinInfo.address);
        const coinProgram = new PublicKey(coinInfo.programId);
        const quoteMint = new PublicKey(quoteInfo.address);
        const quoteProgram = new PublicKey(quoteInfo.programId);

        // ── Link to our token row ──────────────────────────────────────────
        if (row && (row.dexPoolId !== p.state.poolId || row.status !== "graduated")) {
          await db
            .update(schema.tokens)
            .set({ dexPoolId: p.state.poolId, feeKeyNft: p.nft, status: "graduated", ...(row.graduatedAt ? {} : { graduatedAt: new Date() }) })
            .where(eq(schema.tokens.mint, row.mint));
          stats.linked++;
        }

        // ── Claimable? ─────────────────────────────────────────────────────
        const res = await fetch(`${POSITION_API}?id=${p.lockPda}`, { cache: "no-store" });
        if (!res.ok) throw new Error(`position API ${res.status}`);
        const api = (await res.json()) as PositionApi;
        const fee = api.positionInfo?.unclaimedFee;
        if (!fee || fee.usdValue < MIN_HARVEST_USD) {
          stats.skipped++;
          continue;
        }
        const lpFeeAmount = lpFeeToRaw(fee.lp, poolInfo.lpMint.decimals);
        if (lpFeeAmount <= 0n) {
          stats.skipped++;
          continue;
        }

        // ── Harvest ────────────────────────────────────────────────────────
        const coinAta = getAssociatedTokenAddressSync(coinMint, harvest.publicKey, false, coinProgram);
        const quoteAta = getAssociatedTokenAddressSync(quoteMint, harvest.publicKey, false, quoteProgram);
        const coinAtaExisted = Boolean(await connection.getAccountInfo(coinAta));
        const coinBefore = coinAtaExisted ? await tokenBalance(connection, coinAta) : 0n;
        const quoteBefore = quoteIsSol ? 0n : await tokenBalance(connection, quoteAta);
        const { transaction, signers } = await raydium.cpmm.harvestLockLp({
          poolInfo,
          poolKeys,
          nftMint: new PublicKey(p.nft),
          lpFeeAmount: new BN(lpFeeAmount.toString()),
          txVersion: TxVersion.V0,
          closeWsol: quoteIsSol,
        });
        const harvestSig = await signSendConfirmServer(connection, transaction, [harvest, ...(signers ?? [])]);

        // Quote received: for SOL the wallet's balance change in that
        // transaction (adding back the fee it paid and any rent it put into a
        // new coin ATA); for a token quote, the ATA delta.
        let quoteReceived = 0n;
        if (quoteIsSol) {
          const txInfo = await connection.getTransaction(harvestSig, { maxSupportedTransactionVersion: 0, commitment: "confirmed" });
          if (txInfo?.meta) {
            const keys = txInfo.transaction.message.getAccountKeys({ accountKeysFromLookups: txInfo.meta.loadedAddresses ?? undefined });
            const idx = keys.staticAccountKeys.findIndex((k) => k.equals(harvest.publicKey));
            if (idx >= 0) quoteReceived = BigInt(txInfo.meta.postBalances[idx] - txInfo.meta.preBalances[idx] + txInfo.meta.fee);
          }
          if (!coinAtaExisted) quoteReceived += BigInt((await connection.getAccountInfo(coinAta))?.lamports ?? 0);
          if (quoteReceived < 0n) quoteReceived = 0n;
        } else {
          quoteReceived = (await tokenBalance(connection, quoteAta)) - quoteBefore;
          if (quoteReceived < 0n) quoteReceived = 0n;
        }
        const coin = (await tokenBalance(connection, coinAta)) - coinBefore;
        const quoteUi = (raw: bigint) => Number(raw) / 10 ** quoteInfo.decimals;
        // USD per raw quote unit, from the position API's total (both sides) when the quote is a token.
        const quoteUsdEach = quoteIsSol ? stats.solUsd / LAMPORTS_PER_SOL : quoteReceived > 0n ? fee.usdValue / Number(quoteReceived) : 0;

        await db.insert(schema.feeClaims).values({
          id: randomUUID(),
          source: "cpmm_lp",
          network: NETWORK,
          wallet: harvest.publicKey.toBase58(),
          quoteMint: quoteInfo.address,
          amount: quoteReceived,
          amountUsd: Number(quoteReceived) * quoteUsdEach,
          signature: harvestSig,
        });

        // ── Split: creator + treasury ──────────────────────────────────────
        const creator = row?.creator && row.creator !== harvest.publicKey.toBase58() ? new PublicKey(row.creator) : null;
        const minCreatorQuote = quoteIsSol ? MIN_CREATOR_LAMPORTS : BigInt(Math.max(1, Math.round(0.1 / Math.max(quoteUsdEach, 1e-18)))); // ≥ $0.10
        const quoteSplit = splitFee(quoteReceived, creator ? GRADUATED_CREATOR_SHARE_BPS : 0, minCreatorQuote);
        const coinSplit = splitFee(coin, creator ? GRADUATED_CREATOR_SHARE_BPS : 0, 1n);
        const { blockhash } = await connection.getLatestBlockhash("confirmed");
        const tx = new Transaction({ feePayer: harvest.publicKey, recentBlockhash: blockhash });
        const treasuryPk = new PublicKey(treasury);
        const sendToken = (mint: PublicKey, program: PublicKey, decimals: number, from: PublicKey, to: PublicKey, amount: bigint) => {
          const ata = getAssociatedTokenAddressSync(mint, to, true, program);
          tx.add(createAssociatedTokenAccountIdempotentInstruction(harvest.publicKey, ata, to, mint, program));
          tx.add(createTransferCheckedInstruction(from, mint, ata, harvest.publicKey, amount, decimals, [], program));
        };
        if (quoteIsSol) {
          if (quoteSplit.creator > 0n && creator) tx.add(SystemProgram.transfer({ fromPubkey: harvest.publicKey, toPubkey: creator, lamports: quoteSplit.creator }));
          if (quoteSplit.treasury > 0n) tx.add(SystemProgram.transfer({ fromPubkey: harvest.publicKey, toPubkey: treasuryPk, lamports: quoteSplit.treasury }));
        } else {
          if (quoteSplit.creator > 0n && creator) sendToken(quoteMint, quoteProgram, quoteInfo.decimals, quoteAta, creator, quoteSplit.creator);
          if (quoteSplit.treasury > 0n) sendToken(quoteMint, quoteProgram, quoteInfo.decimals, quoteAta, treasuryPk, quoteSplit.treasury);
        }
        if (coinSplit.creator > 0n && creator) sendToken(coinMint, coinProgram, coinInfo.decimals, coinAta, creator, coinSplit.creator);
        if (coinSplit.treasury > 0n) sendToken(coinMint, coinProgram, coinInfo.decimals, coinAta, treasuryPk, coinSplit.treasury);
        let splitSig: string | null = null;
        if (tx.instructions.length) {
          splitSig = await signSendConfirmServer(connection, tx, [harvest]);
          if (quoteSplit.treasury > 0n) {
            await db.insert(schema.treasuryTransfers).values({
              id: randomUUID(), network: NETWORK, fromWallet: harvest.publicKey.toBase58(), toWallet: treasury, mint: quoteInfo.address,
              amount: quoteSplit.treasury, amountUsd: Number(quoteSplit.treasury) * quoteUsdEach, signature: splitSig, purpose: "lp_fees",
            });
          }
          if (quoteSplit.creator > 0n && creator) {
            await db.insert(schema.creatorPayouts).values({
              id: randomUUID(), network: NETWORK, creator: creator.toBase58(), mint: coinInfo.address, amount: quoteSplit.creator,
              amountUsd: Number(quoteSplit.creator) * quoteUsdEach, signature: splitSig,
              periodStart: row?.graduatedAt ?? new Date(started), periodEnd: new Date(),
            });
          }
        }

        stats.harvested.push({
          mint: coinInfo.address,
          poolId: p.state.poolId,
          nft: p.nft,
          harvestSig,
          splitSig,
          quoteSymbol,
          sol: quoteUi(quoteReceived),
          coin: Number(coin) / 10 ** coinInfo.decimals,
          creatorSol: quoteUi(quoteSplit.creator),
          creatorCoin: Number(coinSplit.creator) / 10 ** coinInfo.decimals,
          usd: fee.usdValue,
        });
        done++;
      } catch (e) {
        const message = e instanceof Error ? e.message : String(e);
        stats.errors.push(`${p.nft.slice(0, 8)}: ${message.slice(0, 200)}`);
        console.error("harvest failed for", p.nft, e);
      }
    }
    stats.harvestBalance = (await connection.getBalance(harvest.publicKey)) / LAMPORTS_PER_SOL;
    return await finish();
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    await db.update(schema.jobRuns).set({ finishedAt: new Date(), ok: false, error: message.slice(0, 500) }).where(eq(schema.jobRuns.id, runId));
    throw e;
  }

  async function finish(): Promise<HarvestStats> {
    stats.ms = Date.now() - started;
    await db
      .update(schema.jobRuns)
      .set({ finishedAt: new Date(), ok: stats.errors.length === 0, error: stats.errors.length ? stats.errors.join(" | ").slice(0, 500) : null, stats: JSON.stringify(stats) })
      .where(eq(schema.jobRuns.id, runId));
    return stats;
  }
}
