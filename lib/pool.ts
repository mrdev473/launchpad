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

/**
 * Creates a Raydium CPMM pool (token/WSOL) — the modern standard AMM that
 * supports Token-2022 and needs no OpenBook market. The SDK is imported
 * lazily because it is heavy and only needed on the liquidity flow.
 */
export async function createCpmmPool(
  p: CreatePoolParams
): Promise<CreatePoolResult> {
  const {
    Raydium,
    TxVersion,
    DEVNET_PROGRAM_ID,
    CREATE_CPMM_POOL_PROGRAM,
    CREATE_CPMM_POOL_FEE_ACC,
    getCpmmPdaAmmConfigId,
    DEV_API_URLS,
  } = await import("@raydium-io/raydium-sdk-v2");
  const { TOKEN_2022_PROGRAM_ID, TOKEN_PROGRAM_ID } = await import(
    "@solana/spl-token"
  );

  const isDevnet = p.network === "devnet";

  const raydium = await Raydium.load({
    connection: p.connection,
    owner: p.owner,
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

  // Sign the pool transaction (and the optional platform-fee transfer) in a
  // single wallet prompt, then send sequentially.
  const txs: (Transaction | VersionedTransaction)[] = [transaction];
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

  const poolSig = await p.connection.sendRawTransaction(signed[0].serialize());
  const latest = await p.connection.getLatestBlockhash();
  const result = await p.connection.confirmTransaction(
    { signature: poolSig, ...latest },
    "confirmed"
  );
  if (result.value.err) {
    throw new Error(`Pool creation failed: ${JSON.stringify(result.value.err)}`);
  }

  if (signed.length > 1) {
    // Fee is best-effort: the pool already exists at this point.
    try {
      const feeSig = await p.connection.sendRawTransaction(
        signed[1].serialize()
      );
      await p.connection.confirmTransaction(
        { signature: feeSig, ...latest },
        "confirmed"
      );
    } catch {
      // ignore — never fail the flow after the pool is live
    }
  }

  return {
    txId: poolSig,
    poolId: extInfo.address.poolId.toString(),
    lpMint: extInfo.address.lpMint.toString(),
  };
}
