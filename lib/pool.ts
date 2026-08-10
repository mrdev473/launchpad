import {
  Connection,
  LAMPORTS_PER_SOL,
  PublicKey,
  SystemProgram,
  Transaction,
  VersionedTransaction,
} from "@solana/web3.js";
import BN from "bn.js";
import type { Network } from "./network";

export const WSOL_MINT = "So11111111111111111111111111111111111111112";

/** Raydium's own protocol fee for creating a CPMM pool. */
export const RAYDIUM_POOL_FEE_SOL = 0.15;

export interface CreatePoolParams {
  connection: Connection;
  owner: PublicKey;
  /** Wallet-adapter signAllTransactions (or a keypair shim in tests). */
  signAllTransactions: <T extends Transaction | VersionedTransaction>(
    txs: T[]
  ) => Promise<T[]>;
  network: Network;
  /** The Token-2022 mint to pool against SOL. */
  mint: string;
  mintDecimals: number;
  /** Raw token units to deposit (already multiplied by 10^decimals). */
  tokenAmount: bigint;
  /** Lamports of SOL to pair. */
  solAmount: bigint;
  /** Optional platform fee, sent in a second transaction signed together. */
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
 * Signs the main transaction plus an optional platform-fee transfer in one
 * wallet prompt, sends the main transaction, and confirms it. The fee is
 * best-effort: once the main transaction lands we never fail the flow.
 */
async function signSendConfirm(p: {
  connection: Connection;
  owner: PublicKey;
  signAllTransactions: CreatePoolParams["signAllTransactions"];
  transaction: Transaction | VersionedTransaction;
  fee?: { recipient: PublicKey; sol: number };
  errorLabel: string;
}): Promise<string> {
  const txs: (Transaction | VersionedTransaction)[] = [p.transaction];
  if (p.fee && p.fee.sol > 0) {
    const feeTx = new Transaction().add(
      SystemProgram.transfer({
        fromPubkey: p.owner,
        toPubkey: p.fee.recipient,
        lamports: Math.round(p.fee.sol * LAMPORTS_PER_SOL),
      })
    );
    feeTx.feePayer = p.owner;
    feeTx.recentBlockhash = (
      await p.connection.getLatestBlockhash()
    ).blockhash;
    txs.push(feeTx);
  }

  const signed = await p.signAllTransactions(txs);

  const mainSig = await p.connection.sendRawTransaction(signed[0].serialize());
  const latest = await p.connection.getLatestBlockhash();
  const result = await p.connection.confirmTransaction(
    { signature: mainSig, ...latest },
    "confirmed"
  );
  if (result.value.err) {
    throw new Error(`${p.errorLabel}: ${JSON.stringify(result.value.err)}`);
  }

  if (signed.length > 1) {
    try {
      const feeSig = await p.connection.sendRawTransaction(
        signed[1].serialize()
      );
      await p.connection.confirmTransaction(
        { signature: feeSig, ...latest },
        "confirmed"
      );
    } catch {
      // ignore — never fail the flow after the main transaction landed
    }
  }

  return mainSig;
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
  });

  const poolSig = await signSendConfirm({
    connection: p.connection,
    owner: p.owner,
    signAllTransactions: p.signAllTransactions,
    transaction,
    fee: p.fee,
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
  signAllTransactions: CreatePoolParams["signAllTransactions"];
  network: Network;
  poolId: string;
  /** Raw LP tokens to burn. */
  lpAmount: bigint;
  /** Optional platform fee, sent in a second transaction signed together. */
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
  });

  const txId = await signSendConfirm({
    connection: p.connection,
    owner: p.owner,
    signAllTransactions: p.signAllTransactions,
    transaction,
    fee: p.fee,
    errorLabel: "Withdrawal failed",
  });

  return { txId };
}
