import {
  Connection,
  LAMPORTS_PER_SOL,
  PublicKey,
  Transaction,
  VersionedTransaction,
} from "@solana/web3.js";
import BN from "bn.js";
import type { Network } from "./network";
import {
  explainSimulationError,
  explainTransactionFailure,
} from "./simulation-error";

export const WSOL_MINT = "So11111111111111111111111111111111111111112";

/** Raydium's own protocol fee for creating a CPMM pool. */
export const RAYDIUM_POOL_FEE_SOL = 0.15;

export interface CreatePoolParams {
  connection: Connection;
  owner: PublicKey;
  /**
   * Signs AND broadcasts one transaction, returning the signature. In the
   * browser pass the wallet adapter's sendTransaction so the wallet signs
   * first and broadcasts itself — Phantom flags dApp-side broadcasting of
   * wallet-signed transactions as a malicious-dApp signal.
   */
  sendTransaction: (
    tx: Transaction | VersionedTransaction
  ) => Promise<string>;
  network: Network;
  /** The Token-2022 mint to pool against SOL. */
  mint: string;
  mintDecimals: number;
  /** Raw token units to deposit (already multiplied by 10^decimals). */
  tokenAmount: bigint;
  /** Lamports of SOL to pair. */
  solAmount: bigint;
  /** Optional platform fee, appended inside the same transaction. */
  fee?: { recipient: PublicKey; sol: number };
}

export interface CreatePoolResult {
  txId: string;
  poolId: string;
  lpMint: string;
}

/** Loads a Raydium SDK instance configured for the given network. */
async function loadRaydium(
  connection: Connection,
  owner: PublicKey,
  network: Network
) {
  const { Raydium, DEV_API_URLS } = await import("@raydium-io/raydium-sdk-v2");
  const isDevnet = network === "devnet";
  return Raydium.load({
    connection,
    owner,
    cluster: isDevnet ? "devnet" : "mainnet",
    disableFeatureCheck: true,
    disableLoadToken: true,
    blockhashCommitment: "confirmed",
    ...(isDevnet
      ? {
          urlConfigs: {
            ...DEV_API_URLS,
            BASE_HOST: "https://api-v3-devnet.raydium.io",
            OWNER_BASE_HOST: "https://owner-v1-devnet.raydium.io",
            SWAP_HOST: "https://transaction-v1-devnet.raydium.io",
          },
        }
      : {}),
  });
}

/**
 * Priority fee so the transaction actually lands when Solana is busy — without
 * one, validators skip it and the blockhash expires ("block height exceeded").
 * Uses the 75th percentile of recent fees paid for the accounts involved,
 * clamped so it never costs more than ~0.001 SOL at the given unit limit.
 */
const MIN_MICRO_LAMPORTS = 100_000;
const MAX_MICRO_LAMPORTS = 3_000_000;

async function priorityFee(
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

/** The platform fee as the SDK's tip config: a transfer inside the same tx. */
function feeTip(fee?: { recipient: PublicKey; sol: number }) {
  if (!fee || fee.sol <= 0) return undefined;
  return {
    address: fee.recipient,
    amount: new BN(Math.round(fee.sol * LAMPORTS_PER_SOL)),
  };
}

/**
 * Pre-simulates, then lets the wallet sign-and-broadcast the transaction and
 * confirms it. A transaction that would fail must never reach the wallet:
 * Phantom shows its malicious-dApp warning whenever its own simulation fails.
 */
async function sendAndConfirm(p: {
  connection: Connection;
  sendTransaction: CreatePoolParams["sendTransaction"];
  transaction: VersionedTransaction;
  errorLabel: string;
}): Promise<string> {
  const sim = await p.connection.simulateTransaction(p.transaction, {
    sigVerify: false,
    replaceRecentBlockhash: true,
  });
  if (sim.value.err) {
    throw new Error(
      `${p.errorLabel} — ${explainSimulationError(sim.value.err, sim.value.logs)}`
    );
  }

  const blockhash = p.transaction.message.recentBlockhash;
  const sig = await p.sendTransaction(p.transaction);
  await waitForConfirmation(p.connection, sig, blockhash, p.errorLabel);
  return sig;
}

/**
 * Polls until the signature is confirmed, or until the transaction's OWN
 * blockhash has expired (then it can never land). Checking against a fresh
 * blockhash instead — as before — could report "expired" for a transaction
 * that was still valid, or wait on the wrong window.
 */
async function waitForConfirmation(
  connection: Connection,
  sig: string,
  blockhash: string,
  errorLabel: string
): Promise<void> {
  const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
  for (;;) {
    const { value } = await connection.getSignatureStatuses([sig]);
    const status = value[0];
    if (status?.err) {
      throw new Error(`${errorLabel} — ${explainTransactionFailure(status.err)}`);
    }
    if (
      status?.confirmationStatus === "confirmed" ||
      status?.confirmationStatus === "finalized"
    ) {
      return;
    }
    const valid = await connection
      .isBlockhashValid(blockhash, { commitment: "confirmed" })
      .then((r) => r.value)
      .catch(() => true);
    if (!valid) {
      // One last look: it may have landed in the final valid block.
      await sleep(2_000);
      const last = (await connection.getSignatureStatuses([sig])).value[0];
      if (last && !last.err && last.confirmationStatus) return;
      throw new Error(
        `${errorLabel} — Solana was too busy and the transaction didn't get ` +
          `through in time. Nothing was sent and your funds haven't moved. ` +
          `Please try again.`
      );
    }
    await sleep(2_000);
  }
}

/**
 * Creates a Raydium CPMM pool (token/WSOL) — the modern standard AMM that
 * supports Token-2022 and needs no OpenBook market. The SDK is imported
 * lazily because it is heavy and only needed on the liquidity flow.
 */
export async function createCpmmPool(
  p: CreatePoolParams
): Promise<CreatePoolResult> {
  const {
    TxVersion,
    DEVNET_PROGRAM_ID,
    CREATE_CPMM_POOL_PROGRAM,
    CREATE_CPMM_POOL_FEE_ACC,
    getCpmmPdaAmmConfigId,
  } = await import("@raydium-io/raydium-sdk-v2");
  const { TOKEN_2022_PROGRAM_ID, TOKEN_PROGRAM_ID } = await import(
    "@solana/spl-token"
  );

  const isDevnet = p.network === "devnet";

  const raydium = await loadRaydium(p.connection, p.owner, p.network);

  const programId = isDevnet
    ? DEVNET_PROGRAM_ID.CREATE_CPMM_POOL_PROGRAM
    : CREATE_CPMM_POOL_PROGRAM;
  const poolFeeAccount = isDevnet
    ? DEVNET_PROGRAM_ID.CREATE_CPMM_POOL_FEE_ACC
    : CREATE_CPMM_POOL_FEE_ACC;

  const feeConfigs = await raydium.api.getCpmmConfigs();
  if (isDevnet) {
    feeConfigs.forEach((config) => {
      config.id = getCpmmPdaAmmConfigId(programId, config.index)
        .publicKey.toBase58();
    });
  }

  const tokenMint = {
    address: p.mint,
    programId: TOKEN_2022_PROGRAM_ID.toBase58(),
    decimals: p.mintDecimals,
  };
  const solMint = {
    address: WSOL_MINT,
    programId: TOKEN_PROGRAM_ID.toBase58(),
    decimals: 9,
  };

  // The CPMM program requires mintA < mintB in byte order; keep the deposit
  // amounts aligned with whichever ordering applies.
  const tokenFirst =
    new PublicKey(p.mint)
      .toBuffer()
      .compare(new PublicKey(WSOL_MINT).toBuffer()) < 0;
  const [mintA, mintB] = tokenFirst ? [tokenMint, solMint] : [solMint, tokenMint];
  const [amountA, amountB] = tokenFirst
    ? [p.tokenAmount, p.solAmount]
    : [p.solAmount, p.tokenAmount];

  const { transaction, extInfo } = await raydium.cpmm.createPool({
    programId,
    poolFeeAccount,
    mintA,
    mintB,
    mintAAmount: new BN(amountA.toString()),
    mintBAmount: new BN(amountB.toString()),
    startTime: new BN(0),
    feeConfig: feeConfigs[0],
    addSupportMintExt: true,
    associatedOnly: false,
    ownerInfo: { useSOLBalance: true },
    txVersion: TxVersion.V0,
    txTipConfig: feeTip(p.fee),
    computeBudgetConfig: await priorityFee(p.connection, 400_000),
  });

  const poolSig = await sendAndConfirm({
    connection: p.connection,
    sendTransaction: p.sendTransaction,
    transaction,
    errorLabel: "Pool creation failed",
  });

  return {
    txId: poolSig,
    poolId: extInfo.address.poolId.toString(),
    lpMint: extInfo.address.lpMint.toString(),
  };
}

/** The connected wallet's stake in a token/WSOL CPMM pool. */
export interface PoolPosition {
  poolId: string;
  lpMint: string;
  lpDecimals: number;
  /** Raw LP tokens held by the owner. */
  lpBalance: bigint;
  /** Raw total LP supply. */
  lpSupply: bigint;
  /** Raw token units currently in the pool. */
  tokenReserve: bigint;
  tokenDecimals: number;
  /** Lamports of (wrapped) SOL currently in the pool. */
  solReserve: bigint;
}

/**
 * Finds the token/WSOL CPMM pool for a mint and reads the owner's LP stake.
 * Returns null when no pool exists for the pair.
 */
export async function findPoolPosition(p: {
  connection: Connection;
  owner: PublicKey;
  network: Network;
  mint: string;
}): Promise<PoolPosition | null> {
  const { DEVNET_PROGRAM_ID, CREATE_CPMM_POOL_PROGRAM, CpmmPoolInfoLayout } =
    await import("@raydium-io/raydium-sdk-v2");
  const { getAssociatedTokenAddressSync } = await import("@solana/spl-token");

  const programId =
    p.network === "devnet"
      ? DEVNET_PROGRAM_ID.CREATE_CPMM_POOL_PROGRAM
      : CREATE_CPMM_POOL_PROGRAM;

  // Pool creation enforces mintA < mintB in byte order, so a single filtered
  // scan finds the pool without fetching any account data.
  const tokenFirst =
    new PublicKey(p.mint)
      .toBuffer()
      .compare(new PublicKey(WSOL_MINT).toBuffer()) < 0;
  const [mintA, mintB] = tokenFirst
    ? [p.mint, WSOL_MINT]
    : [WSOL_MINT, p.mint];
  const accounts = await p.connection.getProgramAccounts(programId, {
    dataSlice: { offset: 0, length: 0 },
    filters: [
      { dataSize: CpmmPoolInfoLayout.span },
      { memcmp: { offset: CpmmPoolInfoLayout.offsetOf("mintA"), bytes: mintA } },
      { memcmp: { offset: CpmmPoolInfoLayout.offsetOf("mintB"), bytes: mintB } },
    ],
  });
  if (accounts.length === 0) return null;
  const poolId = accounts[0].pubkey;

  const raydium = await loadRaydium(p.connection, p.owner, p.network);
  const info = await raydium.cpmm.getRpcPoolInfo(poolId.toBase58());

  const lpAta = getAssociatedTokenAddressSync(info.mintLp, p.owner);
  const lpBal = await p.connection
    .getTokenAccountBalance(lpAta, "confirmed")
    .catch(() => null);

  const [tokenReserve, solReserve] = tokenFirst
    ? [info.baseReserve, info.quoteReserve]
    : [info.quoteReserve, info.baseReserve];

  return {
    poolId: poolId.toBase58(),
    lpMint: info.mintLp.toBase58(),
    lpDecimals: info.lpDecimals,
    lpBalance: BigInt(lpBal?.value.amount ?? "0"),
    lpSupply: BigInt(info.lpAmount.toString()),
    tokenReserve: BigInt(tokenReserve.toString()),
    tokenDecimals: tokenFirst ? info.mintDecimalA : info.mintDecimalB,
    solReserve: BigInt(solReserve.toString()),
  };
}

export interface WithdrawParams {
  connection: Connection;
  owner: PublicKey;
  sendTransaction: CreatePoolParams["sendTransaction"];
  network: Network;
  poolId: string;
  /** Raw LP tokens to burn. */
  lpAmount: bigint;
  /** Optional platform fee, appended inside the same transaction. */
  fee?: { recipient: PublicKey; sol: number };
}

/**
 * Burns LP tokens to withdraw both sides of a CPMM pool back to the owner's
 * wallet (the WSOL side is unwrapped to native SOL).
 */
export async function withdrawCpmmLiquidity(
  p: WithdrawParams
): Promise<{ txId: string }> {
  const { TxVersion, Percent } = await import("@raydium-io/raydium-sdk-v2");

  const raydium = await loadRaydium(p.connection, p.owner, p.network);
  const { poolInfo, poolKeys } = await raydium.cpmm.getPoolInfoFromRpc(
    p.poolId
  );

  const { transaction } = await raydium.cpmm.withdrawLiquidity({
    poolInfo,
    poolKeys,
    lpAmount: new BN(p.lpAmount.toString()),
    slippage: new Percent(1, 100),
    closeWsol: true,
    txVersion: TxVersion.V0,
    txTipConfig: feeTip(p.fee),
    computeBudgetConfig: await priorityFee(p.connection, 300_000, [
      new PublicKey(p.poolId),
    ]),
  });

  const txId = await sendAndConfirm({
    connection: p.connection,
    sendTransaction: p.sendTransaction,
    transaction,
    errorLabel: "Withdrawal failed",
  });

  return { txId };
}
