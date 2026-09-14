/**
 * Fee claim + sweep (every 15 minutes).
 *
 * LaunchLab accrues our platform fee for every pool into ONE vault per
 * (platform, quote mint). The claimer wallet — the PlatformConfig's
 * platformClaimFeeWallet — pulls it with claimVaultPlatformFee, unwraps the
 * WSOL, and everything above a small reserve is swept to the treasury. Coins
 * paired with a token (USDC, xStocks, memes) have their own vault per quote;
 * those are claimed the same way and the tokens are sent to the treasury's
 * token account as-is. Every claim and sweep is recorded (fee_claims /
 * treasury_transfers) and the run itself in job_runs.
 */

import { randomUUID } from "crypto";
import { eq } from "drizzle-orm";
import {
  Connection,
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
import { LAUNCHLAB_PLATFORM_ID } from "@/lib/curve/params";
import { getDb, schema } from "@/lib/db/client";
import { LAUNCHLAB_PROGRAM_ID } from "@/lib/launchlab/config";
import type { Network } from "@/lib/network";
import { serverConnection } from "@/lib/server-rpc";
import { loadServerKeypair } from "@/lib/server/keys";
import { signSendConfirmServer } from "@/lib/server/send";
import { fetchSolPriceUsd } from "@/lib/token-data";
import { fetchQuotePricesUsd } from "@/lib/quotes/price";
import { programOf, quoteBalance, TOKEN_QUOTES, transferQuoteTx, uiOf } from "@/lib/jobs/quote-tokens";

const WSOL = new PublicKey("So11111111111111111111111111111111111111112");
const NETWORK: Network = process.env.NEXT_PUBLIC_NETWORK === "devnet" ? "devnet" : "mainnet-beta";

/** Don't bother claiming dust (tx fees would eat it). */
export const MIN_CLAIM_LAMPORTS = 10_000_000n; // 0.01 SOL
/** What the claimer keeps for its own transaction fees. */
export const CLAIMER_RESERVE_LAMPORTS = BigInt(
  Math.round(Number(process.env.CLAIMER_RESERVE_SOL ?? 0.05) * LAMPORTS_PER_SOL)
);
export const MIN_SWEEP_LAMPORTS = 5_000_000n; // 0.005 SOL
/** The harvest wallet (graduated-pool fees) is topped up from claims when it
 *  runs low, so nobody has to fund it by hand. */
export const HARVEST_TOPUP_LAMPORTS = 50_000_000n; // 0.05 SOL
export const HARVEST_LOW_LAMPORTS = 20_000_000n; // 0.02 SOL
/** Token-quoted vaults are claimed once they hold at least this much (USD). */
export const MIN_TOKEN_CLAIM_USD = 2;

export interface TokenClaim {
  symbol: string;
  mint: string;
  claimed: number;
  claimedUsd: number;
  claimSig: string | null;
  sweepSig: string | null;
}

export interface ClaimStats {
  vaultBefore: number;
  claimed: number;
  claimSig: string | null;
  swept: number;
  sweepSig: string | null;
  toppedUp: number;
  claimerBalance: number;
  solUsd: number;
  /** Non-SOL quote vaults claimed this run. */
  tokens: TokenClaim[];
  ms: number;
}

/** Current platform-vault balance (SOL) and the creator vault owed to launcher-created coins,
 *  plus every token-quoted vault that holds anything. */
export async function readVaults(connection: Connection): Promise<{ platformVaultSol: number; launcherCreatorVaultSol: number; tokenVaults: { symbol: string; platform: number; creators: number }[] }> {
  const { getPdaPlatformVault, getPdaCreatorVault } = await import("@raydium-io/raydium-sdk-v2");
  const program = new PublicKey(LAUNCHLAB_PROGRAM_ID[NETWORK]);
  const platform = new PublicKey(LAUNCHLAB_PLATFORM_ID);
  const vault = getPdaPlatformVault(program, platform, WSOL).publicKey;
  const platformVaultSol = await connection
    .getTokenAccountBalance(vault)
    .then((b) => Number(b.value.amount) / LAMPORTS_PER_SOL)
    .catch(() => 0);
  let launcherCreatorVaultSol = 0;
  const launcherPub = process.env.NEXT_PUBLIC_LAUNCHER_WALLET;
  if (launcherPub) {
    const cv = getPdaCreatorVault(program, new PublicKey(launcherPub), WSOL).publicKey;
    launcherCreatorVaultSol = await connection
      .getTokenAccountBalance(cv)
      .then((b) => Number(b.value.amount) / LAMPORTS_PER_SOL)
      .catch(() => 0);
  }
  const tokenVaults: { symbol: string; platform: number; creators: number }[] = [];
  for (const q of TOKEN_QUOTES) {
    const mint = new PublicKey(q.mint);
    const [p, c] = await Promise.all([
      connection.getTokenAccountBalance(getPdaPlatformVault(program, platform, mint).publicKey).then((b) => BigInt(b.value.amount)).catch(() => 0n),
      launcherPub ? connection.getTokenAccountBalance(getPdaCreatorVault(program, new PublicKey(launcherPub), mint).publicKey).then((b) => BigInt(b.value.amount)).catch(() => 0n) : Promise.resolve(0n),
    ]);
    if (p > 0n || c > 0n) tokenVaults.push({ symbol: q.symbol, platform: uiOf(q, p), creators: uiOf(q, c) });
  }
  return { platformVaultSol, launcherCreatorVaultSol, tokenVaults };
}

/** Claim every token-quoted platform vault worth claiming and forward the tokens to the treasury. */
async function claimTokenVaults(connection: Connection, claimer: Keypair, treasury: PublicKey): Promise<TokenClaim[]> {
  const out: TokenClaim[] = [];
  if (!TOKEN_QUOTES.length) return out;
  const { getPdaPlatformVault, Raydium, TxVersion } = await import("@raydium-io/raydium-sdk-v2");
  const program = new PublicKey(LAUNCHLAB_PROGRAM_ID[NETWORK]);
  const platform = new PublicKey(LAUNCHLAB_PLATFORM_ID);
  const prices = await fetchQuotePricesUsd(TOKEN_QUOTES.map((q) => q.mint)).catch(() => ({}) as Record<string, number>);
  let raydium: Awaited<ReturnType<typeof Raydium.load>> | null = null;
  const db = getDb();
  for (const q of TOKEN_QUOTES) {
    const mint = new PublicKey(q.mint);
    const vault = getPdaPlatformVault(program, platform, mint).publicKey;
    const raw = await connection.getTokenAccountBalance(vault).then((b) => BigInt(b.value.amount)).catch(() => 0n);
    const usd = uiOf(q, raw) * (prices[q.mint] ?? 0);
    if (raw <= 0n || usd < MIN_TOKEN_CLAIM_USD) continue;
    try {
      raydium ??= await Raydium.load({ connection, owner: claimer, cluster: NETWORK === "devnet" ? "devnet" : "mainnet", disableFeatureCheck: true, disableLoadToken: true, blockhashCommitment: "confirmed" });
      const { transaction } = await raydium.launchpad.claimVaultPlatformFee({
        programId: program, platformId: platform, mintB: mint, mintBProgram: programOf(q), claimFeeWallet: claimer.publicKey, txVersion: TxVersion.V0,
      });
      const claimSig = await signSendConfirmServer(connection, transaction, [claimer]);
      await db.insert(schema.feeClaims).values({
        id: randomUUID(), source: "curve_platform", network: NETWORK, wallet: claimer.publicKey.toBase58(), quoteMint: q.mint,
        amount: raw, amountUsd: usd, signature: claimSig,
      });
      // Forward whatever now sits in the claimer's token account (this claim + any earlier leftovers).
      const held = await quoteBalance(connection, q, claimer.publicKey);
      let sweepSig: string | null = null;
      if (held > 0n) {
        sweepSig = await signSendConfirmServer(connection, await transferQuoteTx(connection, q, claimer.publicKey, treasury, held), [claimer]);
        await db.insert(schema.treasuryTransfers).values({
          id: randomUUID(), network: NETWORK, fromWallet: claimer.publicKey.toBase58(), toWallet: treasury.toBase58(), mint: q.mint,
          amount: held, amountUsd: uiOf(q, held) * (prices[q.mint] ?? 0), signature: sweepSig, purpose: "sweep",
        });
      }
      out.push({ symbol: q.symbol, mint: q.mint, claimed: uiOf(q, raw), claimedUsd: usd, claimSig, sweepSig });
    } catch (e) {
      console.error(`claim of ${q.symbol} platform vault failed`, e);
      out.push({ symbol: q.symbol, mint: q.mint, claimed: 0, claimedUsd: 0, claimSig: null, sweepSig: null });
    }
  }
  return out;
}

export async function claimAndSweep(): Promise<ClaimStats> {
  const started = Date.now();
  const db = getDb();
  const runId = randomUUID();
  await db.insert(schema.jobRuns).values({ id: runId, job: "claim-fees" });

  try {
    if (!LAUNCHLAB_PLATFORM_ID) throw new Error("NEXT_PUBLIC_LAUNCHLAB_PLATFORM_ID not set");
    const treasury = process.env.TREASURY_WALLET || process.env.TREASURY_WALLET_MAINNET;
    if (!treasury) throw new Error("TREASURY_WALLET not set");
    const claimer: Keypair = loadServerKeypair("CLAIMER", NETWORK);
    const connection = serverConnection(NETWORK);
    const solUsd = await fetchSolPriceUsd().catch(() => 0);
    const { platformVaultSol } = await readVaults(connection);
    const vaultLamports = BigInt(Math.round(platformVaultSol * LAMPORTS_PER_SOL));

    // ── Claim ──────────────────────────────────────────────────────────────
    let claimSig: string | null = null;
    let claimed = 0n;
    if (vaultLamports >= MIN_CLAIM_LAMPORTS) {
      const { Raydium, TxVersion } = await import("@raydium-io/raydium-sdk-v2");
      const raydium = await Raydium.load({
        connection,
        owner: claimer,
        cluster: NETWORK === "devnet" ? "devnet" : "mainnet",
        disableFeatureCheck: true,
        disableLoadToken: true,
        blockhashCommitment: "confirmed",
      });
      const before = await connection.getBalance(claimer.publicKey);
      const { transaction } = await raydium.launchpad.claimVaultPlatformFee({
        programId: new PublicKey(LAUNCHLAB_PROGRAM_ID[NETWORK]),
        platformId: new PublicKey(LAUNCHLAB_PLATFORM_ID),
        mintB: WSOL,
        claimFeeWallet: claimer.publicKey,
        txVersion: TxVersion.V0,
      });
      claimSig = await signSendConfirmServer(connection, transaction, [claimer]);

      // The claim lands as WSOL in the claimer's ATA; unwrap it.
      const wsolAta = getAssociatedTokenAddressSync(WSOL, claimer.publicKey, false, TOKEN_PROGRAM_ID);
      const wsolAcc = await connection.getAccountInfo(wsolAta);
      if (wsolAcc) {
        const { blockhash } = await connection.getLatestBlockhash("confirmed");
        const unwrap = new Transaction({ feePayer: claimer.publicKey, recentBlockhash: blockhash }).add(
          createCloseAccountInstruction(wsolAta, claimer.publicKey, claimer.publicKey, [], TOKEN_PROGRAM_ID)
        );
        await signSendConfirmServer(connection, unwrap, [claimer]);
      }
      const after = await connection.getBalance(claimer.publicKey);
      claimed = BigInt(Math.max(0, after - before)) || vaultLamports;
      await db.insert(schema.feeClaims).values({
        id: randomUUID(),
        source: "curve_platform",
        network: NETWORK,
        wallet: claimer.publicKey.toBase58(),
        quoteMint: WSOL.toBase58(),
        amount: vaultLamports,
        amountUsd: (Number(vaultLamports) / LAMPORTS_PER_SOL) * solUsd,
        signature: claimSig,
      });
    }

    // ── Token-quoted vaults (USDC, xStocks, memes) ─────────────────────────
    const tokens = await claimTokenVaults(connection, claimer, new PublicKey(treasury));

    // ── Top up the harvest wallet when it runs low ─────────────────────────
    let toppedUp = 0n;
    const harvestWallet = process.env.HARVEST_WALLET;
    if (harvestWallet) {
      const [harvestBal, claimerBal] = await Promise.all([
        connection.getBalance(new PublicKey(harvestWallet)),
        connection.getBalance(claimer.publicKey),
      ]);
      if (BigInt(harvestBal) < HARVEST_LOW_LAMPORTS && BigInt(claimerBal) - CLAIMER_RESERVE_LAMPORTS >= HARVEST_TOPUP_LAMPORTS) {
        const { blockhash } = await connection.getLatestBlockhash("confirmed");
        const tx = new Transaction({ feePayer: claimer.publicKey, recentBlockhash: blockhash }).add(
          SystemProgram.transfer({ fromPubkey: claimer.publicKey, toPubkey: new PublicKey(harvestWallet), lamports: HARVEST_TOPUP_LAMPORTS })
        );
        const sig = await signSendConfirmServer(connection, tx, [claimer]);
        toppedUp = HARVEST_TOPUP_LAMPORTS;
        await db.insert(schema.treasuryTransfers).values({
          id: randomUUID(), network: NETWORK, fromWallet: claimer.publicKey.toBase58(), toWallet: harvestWallet, mint: WSOL.toBase58(),
          amount: toppedUp, amountUsd: (Number(toppedUp) / LAMPORTS_PER_SOL) * solUsd, signature: sig, purpose: "topup",
        });
      }
    }

    // ── Sweep ──────────────────────────────────────────────────────────────
    let sweepSig: string | null = null;
    let swept = 0n;
    const balance = BigInt(await connection.getBalance(claimer.publicKey));
    const excess = balance - CLAIMER_RESERVE_LAMPORTS;
    if (excess >= MIN_SWEEP_LAMPORTS) {
      const { blockhash } = await connection.getLatestBlockhash("confirmed");
      const tx = new Transaction({ feePayer: claimer.publicKey, recentBlockhash: blockhash }).add(
        SystemProgram.transfer({ fromPubkey: claimer.publicKey, toPubkey: new PublicKey(treasury), lamports: excess })
      );
      sweepSig = await signSendConfirmServer(connection, tx, [claimer]);
      swept = excess;
      await db.insert(schema.treasuryTransfers).values({
        id: randomUUID(),
        network: NETWORK,
        fromWallet: claimer.publicKey.toBase58(),
        toWallet: treasury,
        mint: WSOL.toBase58(),
        amount: excess,
        amountUsd: (Number(excess) / LAMPORTS_PER_SOL) * solUsd,
        signature: sweepSig,
        purpose: "sweep",
      });
    }

    const stats: ClaimStats = {
      vaultBefore: platformVaultSol,
      claimed: Number(claimed) / LAMPORTS_PER_SOL,
      claimSig,
      swept: Number(swept) / LAMPORTS_PER_SOL,
      sweepSig,
      toppedUp: Number(toppedUp) / LAMPORTS_PER_SOL,
      claimerBalance: Number(await connection.getBalance(claimer.publicKey)) / LAMPORTS_PER_SOL,
      solUsd,
      tokens,
      ms: Date.now() - started,
    };
    await db.update(schema.jobRuns).set({ finishedAt: new Date(), ok: true, stats: JSON.stringify(stats) }).where(eqId(runId));
    return stats;
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    await db.update(schema.jobRuns).set({ finishedAt: new Date(), ok: false, error: message.slice(0, 500) }).where(eqId(runId));
    throw e;
  }
}

function eqId(id: string) {
  return eq(schema.jobRuns.id, id);
}
