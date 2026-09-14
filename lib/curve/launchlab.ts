/**
 * Raydium LaunchLab implementation of CurveProvider. The SDK is imported
 * lazily (it is heavy) and only used to BUILD transactions; signing happens
 * in the user's wallet.
 */

import {
  Connection,
  Keypair,
  PublicKey,
  Transaction,
  VersionedTransaction,
} from "@solana/web3.js";
import BN from "bn.js";
import { TOKEN_PROGRAM_ID } from "@solana/spl-token";
import { LAUNCHLAB_PROGRAM_ID } from "@/lib/launchlab/config";
import type { Network } from "@/lib/network";
import { feeRatesFromDecoded, poolStateFromDecoded } from "./math";
import {
  CURVE_SUPPLY,
  CURVE_TOKEN_DECIMALS,
  CURVE_TOTAL_FUND_RAISING,
  CURVE_TOTAL_SELL,
  LAUNCHLAB_PLATFORM_ID,
} from "./params";
import type {
  ClaimCreatorFeeParams,
  CreatePoolParams,
  CreatePoolResult,
  CurvePoolSnapshot,
  CurveProvider,
  TradeParams,
  TradeResult,
} from "./provider";

const WSOL = new PublicKey("So11111111111111111111111111111111111111112");

type Sdk = typeof import("@raydium-io/raydium-sdk-v2");

async function sdk(): Promise<Sdk> {
  return import("@raydium-io/raydium-sdk-v2");
}

/** SDK instance bound to a connection + owner (never signs: no keypair). */
async function loadRaydium(connection: Connection, owner: PublicKey, network: Network) {
  const { Raydium, DEV_API_URLS } = await sdk();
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

function asVersioned(tx: unknown): VersionedTransaction {
  if (tx instanceof VersionedTransaction) return tx;
  throw new Error("expected a versioned (V0) transaction from the SDK");
}

export class LaunchLabProvider implements CurveProvider {
  readonly id = "launchlab" as const;
  readonly programId: PublicKey;
  readonly platformId: PublicKey;

  constructor(
    readonly network: Network,
    platformId: string = LAUNCHLAB_PLATFORM_ID
  ) {
    if (!platformId) throw new Error("NEXT_PUBLIC_LAUNCHLAB_PLATFORM_ID is not set");
    this.programId = new PublicKey(LAUNCHLAB_PROGRAM_ID[network]);
    this.platformId = new PublicKey(platformId);
  }

  /** Global config for a quote mint (constant-product curve, index 0). Raydium
   *  publishes one per quote permissionlessly; SOL is the default. */
  async configId(quoteMint: PublicKey = WSOL): Promise<PublicKey> {
    const { getPdaLaunchpadConfigId } = await sdk();
    return getPdaLaunchpadConfigId(this.programId, quoteMint, 0, 0).publicKey;
  }

  poolIdForMint(mint: PublicKey, quoteMint: PublicKey = WSOL): PublicKey {
    // Same derivation as the SDK's getPdaLaunchpadPoolId, inlined so it is
    // usable synchronously: seeds ["pool", mintA, mintB].
    return PublicKey.findProgramAddressSync(
      [Buffer.from("pool", "utf8"), mint.toBuffer(), quoteMint.toBuffer()],
      this.programId
    )[0];
  }

  async readPool(connection: Connection, poolId: PublicKey): Promise<CurvePoolSnapshot | null> {
    const { LaunchpadPool, LaunchpadConfig, PlatformConfig } = await sdk();
    const poolAcc = await connection.getAccountInfo(poolId);
    if (!poolAcc || !poolAcc.owner.equals(this.programId)) return null;
    const pool = LaunchpadPool.decode(poolAcc.data);
    const [configAcc, platformAcc] = await connection.getMultipleAccountsInfo([
      pool.configId,
      pool.platformId,
    ]);
    if (!configAcc || !platformAcc) return null;
    const config = LaunchpadConfig.decode(configAcc.data);
    const platform = PlatformConfig.decode(platformAcc.data);
    return {
      provider: "launchlab",
      poolId: poolId.toBase58(),
      mint: pool.mintA.toBase58(),
      quoteMint: pool.mintB.toBase58(),
      creator: pool.creator.toBase58(),
      state: poolStateFromDecoded(pool),
      fees: feeRatesFromDecoded(config, platform),
      configId: pool.configId.toBase58(),
      platformId: pool.platformId.toBase58(),
      vaultA: pool.vaultA.toBase58(),
      vaultB: pool.vaultB.toBase58(),
    };
  }

  /**
   * Batch read (rollup job): pools that share our platform + the SOL config
   * are decoded from one getMultipleAccountsInfo call per 100 pools.
   */
  async readPools(connection: Connection, poolIds: PublicKey[]): Promise<Map<string, CurvePoolSnapshot>> {
    const { LaunchpadPool, LaunchpadConfig, PlatformConfig } = await sdk();
    const out = new Map<string, CurvePoolSnapshot>();
    const configCache = new Map<string, { config: unknown; platform: unknown }>();
    for (let i = 0; i < poolIds.length; i += 100) {
      const chunk = poolIds.slice(i, i + 100);
      const accs = await connection.getMultipleAccountsInfo(chunk);
      for (let j = 0; j < chunk.length; j++) {
        const acc = accs[j];
        if (!acc || !acc.owner.equals(this.programId)) continue;
        const pool = LaunchpadPool.decode(acc.data);
        const key = `${pool.configId.toBase58()}:${pool.platformId.toBase58()}`;
        let cp = configCache.get(key);
        if (!cp) {
          const [c, p] = await connection.getMultipleAccountsInfo([pool.configId, pool.platformId]);
          if (!c || !p) continue;
          cp = { config: LaunchpadConfig.decode(c.data), platform: PlatformConfig.decode(p.data) };
          configCache.set(key, cp);
        }
        out.set(chunk[j].toBase58(), {
          provider: "launchlab",
          poolId: chunk[j].toBase58(),
          mint: pool.mintA.toBase58(),
          quoteMint: pool.mintB.toBase58(),
          creator: pool.creator.toBase58(),
          state: poolStateFromDecoded(pool),
          fees: feeRatesFromDecoded(cp.config as Parameters<typeof feeRatesFromDecoded>[0], cp.platform as Parameters<typeof feeRatesFromDecoded>[1]),
          configId: pool.configId.toBase58(),
          platformId: pool.platformId.toBase58(),
          vaultA: pool.vaultA.toBase58(),
          vaultB: pool.vaultB.toBase58(),
        });
      }
    }
    return out;
  }

  async createPoolTx(p: CreatePoolParams): Promise<CreatePoolResult> {
    const { TxVersion } = await sdk();
    const raydium = await loadRaydium(p.connection, p.owner, this.network);
    const mintKeypair = Keypair.generate();
    const quoteMint = p.quote?.mint ?? WSOL;
    const configId = await this.configId(quoteMint);
    const firstBuy = p.firstBuyQuote > 0n;

    // Two signers (wallet + mint keypair): Phantom only simulates this
    // reliably as a LEGACY transaction signed by the wallet first, with the
    // fee payer and a fresh blockhash already set (docs/phantom-signing.md).
    const { transactions, extInfo } = await raydium.launchpad.createLaunchpad({
      programId: this.programId,
      platformId: this.platformId,
      configId,
      mintA: mintKeypair.publicKey,
      decimals: CURVE_TOKEN_DECIMALS,
      mintBDecimals: p.quote?.decimals ?? 9,
      ...(p.quote && !p.quote.program.equals(TOKEN_PROGRAM_ID) ? { mintBProgram: p.quote.program } : {}),
      name: p.name,
      symbol: p.symbol,
      uri: p.uri,
      migrateType: "cpmm",
      supply: new BN(CURVE_SUPPLY.toString()),
      totalSellA: new BN(CURVE_TOTAL_SELL.toString()),
      totalFundRaisingB: new BN((p.totalFundRaising ?? CURVE_TOTAL_FUND_RAISING).toString()),
      buyAmount: new BN(firstBuy ? p.firstBuyQuote.toString() : "0"),
      createOnly: !firstBuy,
      slippage: new BN(p.slippageBps),
      txVersion: TxVersion.LEGACY,
      extraSigners: [mintKeypair],
    });
    const { blockhash } = await p.connection.getLatestBlockhash("confirmed");
    const txs = transactions.map((tx) => {
      if (!(tx instanceof Transaction)) throw new Error("expected a legacy transaction");
      tx.feePayer = p.owner;
      tx.recentBlockhash = blockhash;
      return tx;
    });
    return {
      transactions: txs,
      // The mint keypair must co-sign the creation (first) transaction only.
      extraSigners: txs.map((_, i) => (i === 0 ? [mintKeypair] : [])),
      mint: mintKeypair.publicKey,
      poolId: extInfo.address.poolId,
    };
  }

  async buyTx(p: TradeParams): Promise<TradeResult> {
    const { TxVersion } = await sdk();
    const raydium = await loadRaydium(p.connection, p.owner, this.network);
    const { transaction } = await raydium.launchpad.buyToken({
      programId: this.programId,
      mintA: p.mint,
      mintB: p.quote?.mint ?? WSOL,
      ...(p.quote && !p.quote.program.equals(TOKEN_PROGRAM_ID) ? { mintBProgram: p.quote.program } : {}),
      buyAmount: new BN(p.amountIn.toString()),
      minMintAAmount: new BN(p.minAmountOut.toString()),
      txVersion: TxVersion.V0,
    });
    return { transaction: asVersioned(transaction) };
  }

  async sellTx(p: TradeParams): Promise<TradeResult> {
    const { TxVersion } = await sdk();
    const raydium = await loadRaydium(p.connection, p.owner, this.network);
    const { transaction } = await raydium.launchpad.sellToken({
      programId: this.programId,
      mintA: p.mint,
      mintB: p.quote?.mint ?? WSOL,
      ...(p.quote && !p.quote.program.equals(TOKEN_PROGRAM_ID) ? { mintBProgram: p.quote.program } : {}),
      sellAmount: new BN(p.amountIn.toString()),
      minAmountB: new BN(p.minAmountOut.toString()),
      txVersion: TxVersion.V0,
    });
    return { transaction: asVersioned(transaction) };
  }

  async claimCreatorFeeTx(p: ClaimCreatorFeeParams): Promise<TradeResult> {
    const { TxVersion } = await sdk();
    const raydium = await loadRaydium(p.connection, p.owner, this.network);
    const { transaction } = await raydium.launchpad.claimCreatorFee({
      programId: this.programId,
      mintB: WSOL,
      txVersion: TxVersion.V0,
    });
    return { transaction: asVersioned(transaction) };
  }
}

/** Provider registry — Phase 2 adds "dbc". */
export function curveProvider(network: Network, id: "launchlab" = "launchlab"): CurveProvider {
  if (id === "launchlab") return new LaunchLabProvider(network);
  throw new Error(`unknown curve provider ${id}`);
}
