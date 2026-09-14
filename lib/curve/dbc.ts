/**
 * Meteora Dynamic Bonding Curve provider — coins quoted in something other
 * than SOL (USDC, tokenized stocks, memes). One partner config per quote
 * mint (lib/curve/dbc-config.ts); pools are created by our launcher wallet
 * (same server-side flow as LaunchLab), trades are signed by the user.
 * The SDK is imported lazily: it is heavy and only needed on these paths.
 */

import { Connection, Keypair, PublicKey, Transaction } from "@solana/web3.js";
import BN from "bn.js";

type Sdk = typeof import("@meteora-ag/dynamic-bonding-curve-sdk");
async function sdk(): Promise<Sdk> {
  return import("@meteora-ag/dynamic-bonding-curve-sdk");
}

export const DBC_PROGRAM_ID = "dbcij3LWUppWqq96dh6gJWwBifmcGfLSB5D4DuSMaqN";

export interface DbcPoolSnapshot {
  provider: "dbc";
  poolId: string;
  configKey: string;
  mint: string;
  quoteMint: string;
  creator: string;
  /** 0 trading · 2 migrated (mirrors the LaunchLab status codes the UI knows). */
  status: number;
  /** Spot price in quote units per token (UI units). */
  priceQuote: number;
  /** Quote raised so far / threshold, UI units. */
  raisedQuote: number;
  targetQuote: number;
  progressBps: number;
  supply: number;
  baseDecimals: number;
  quoteDecimals: number;
  /** Fees waiting for us / the creator (raw quote units). */
  partnerQuoteFee: bigint;
  creatorQuoteFee: bigint;
}

export interface DbcQuote {
  amountOut: bigint;
  minAmountOut: bigint;
  tradingFee: bigint;
  protocolFee: bigint;
  priceImpactPct: number;
}

const decimalsOf = (t: number) => t;

export class DbcProvider {
  readonly id = "dbc" as const;
  constructor(readonly connection: Connection) {}

  private async client() {
    const { DynamicBondingCurveClient } = await sdk();
    return DynamicBondingCurveClient.create(this.connection, "confirmed");
  }

  /** Read a pool + its config into the shape the token page and rollups use. */
  async readPool(poolId: PublicKey): Promise<DbcPoolSnapshot | null> {
    const { getPriceFromSqrtPrice } = await sdk();
    const client = await this.client();
    const account = await client.state.getPool(poolId);
    if (!account) return null;
    const pool = account.poolState;
    const config = await client.state.getPoolConfig(pool.config);
    if (!config) return null;
    const baseDec = decimalsOf(config.tokenDecimal);
    const quoteDec = decimalsOf(config.quoteTokenFlag === 0 ? 9 : config.quoteTokenFlag) as number;
    const quoteDecimals = await this.quoteDecimals(config.quoteMint).catch(() => quoteDec);
    const price = Number(getPriceFromSqrtPrice(pool.sqrtPrice, baseDec, quoteDecimals).toString());
    const raised = Number(pool.quoteReserve.toString()) / 10 ** quoteDecimals;
    const target = Number(config.migrationQuoteThreshold.toString()) / 10 ** quoteDecimals;
    const supply = Number(config.postMigrationTokenSupply.toString()) / 10 ** baseDec;
    return {
      provider: "dbc",
      poolId: poolId.toBase58(),
      configKey: pool.config.toBase58(),
      mint: pool.baseMint.toBase58(),
      quoteMint: config.quoteMint.toBase58(),
      creator: pool.creator.toBase58(),
      status: pool.isMigrated ? 2 : 0,
      priceQuote: price,
      raisedQuote: raised,
      targetQuote: target,
      progressBps: target > 0 ? Math.min(10_000, Math.round((raised / target) * 10_000)) : 0,
      supply,
      baseDecimals: baseDec,
      quoteDecimals,
      partnerQuoteFee: BigInt(pool.partnerQuoteFee.toString()),
      creatorQuoteFee: BigInt(pool.creatorQuoteFee.toString()),
    };
  }

  private decimalsCache = new Map<string, number>();
  async quoteDecimals(mint: PublicKey): Promise<number> {
    const key = mint.toBase58();
    const cached = this.decimalsCache.get(key);
    if (cached !== undefined) return cached;
    const info = await this.connection.getParsedAccountInfo(mint);
    const d = (info.value?.data as { parsed?: { info?: { decimals?: number } } } | null)?.parsed?.info?.decimals;
    if (typeof d !== "number") throw new Error("could not read quote decimals");
    this.decimalsCache.set(key, d);
    return d;
  }

  /** Create the coin + curve. Signers: payer (our launcher) and the new base mint. */
  async createPoolTx(p: { config: PublicKey; payer: PublicKey; creator: PublicKey; name: string; symbol: string; uri: string }): Promise<{ transaction: Transaction; baseMint: Keypair; poolId: PublicKey }> {
    const { deriveDbcPoolAddress } = await sdk();
    const client = await this.client();
    const baseMint = Keypair.generate();
    const config = await client.state.getPoolConfig(p.config);
    if (!config) throw new Error("DBC config not found");
    const tx = await client.creator.createPool({ name: p.name, symbol: p.symbol, uri: p.uri, payer: p.payer, poolCreator: p.creator, config: p.config, baseMint: baseMint.publicKey });
    const { blockhash } = await this.connection.getLatestBlockhash("confirmed");
    tx.feePayer = p.payer;
    tx.recentBlockhash = blockhash;
    const poolId = deriveDbcPoolAddress(config.quoteMint, baseMint.publicKey, p.config);
    return { transaction: tx, baseMint, poolId };
  }

  /** Quote a buy (quote → base) or sell (base → quote) from the live pool state. */
  async quote(poolId: PublicKey, amountIn: bigint, side: "buy" | "sell", slippageBps: number): Promise<DbcQuote> {
    const { swapQuote, getCurrentPoint, getPriceFromSqrtPrice } = await sdk();
    const client = await this.client();
    const account = await client.state.getPool(poolId);
    if (!account) throw new Error("pool not found");
    const pool = account.poolState;
    const config = await client.state.getPoolConfig(pool.config);
    if (!config) throw new Error("config not found");
    const currentPoint = await getCurrentPoint(this.connection, config.activationType);
    const r = swapQuote(account, config, side === "sell", new BN(amountIn.toString()), slippageBps, false, currentPoint, false);
    const before = Number(getPriceFromSqrtPrice(pool.sqrtPrice, config.tokenDecimal, 6).toString());
    const after = Number(getPriceFromSqrtPrice(r.nextSqrtPrice, config.tokenDecimal, 6).toString());
    return {
      amountOut: BigInt(r.outputAmount.toString()),
      minAmountOut: BigInt(r.minimumAmountOut.toString()),
      tradingFee: BigInt(r.tradingFee.toString()),
      protocolFee: BigInt(r.protocolFee.toString()),
      priceImpactPct: before > 0 ? Math.abs((after - before) / before) * 100 : 0,
    };
  }

  /** Swap transaction for the user's wallet (single signer). */
  async swapTx(p: { owner: PublicKey; poolId: PublicKey; amountIn: bigint; minAmountOut: bigint; side: "buy" | "sell" }): Promise<Transaction> {
    const client = await this.client();
    const tx = await client.pool.swap({ owner: p.owner, pool: p.poolId, amountIn: new BN(p.amountIn.toString()), minimumAmountOut: new BN(p.minAmountOut.toString()), swapBaseForQuote: p.side === "sell", referralTokenAccount: null });
    const { blockhash } = await this.connection.getLatestBlockhash("confirmed");
    tx.feePayer = p.owner;
    tx.recentBlockhash = blockhash;
    return tx;
  }

  /** Claim our (partner) share of a pool's trading fees to the claimer wallet. */
  async claimPartnerFeeTx(p: { feeClaimer: PublicKey; poolId: PublicKey; maxQuote: bigint }): Promise<Transaction> {
    const client = await this.client();
    const tx = await client.partner.claimPartnerTradingFee({ feeClaimer: p.feeClaimer, payer: p.feeClaimer, pool: p.poolId, maxBaseAmount: new BN(0), maxQuoteAmount: new BN(p.maxQuote.toString()) });
    const { blockhash } = await this.connection.getLatestBlockhash("confirmed");
    tx.feePayer = p.feeClaimer;
    tx.recentBlockhash = blockhash;
    return tx;
  }

  /** Claim the creator share (our launcher is the on-chain creator; the payout job forwards it). */
  async claimCreatorFeeTx(p: { creator: PublicKey; poolId: PublicKey; maxQuote: bigint }): Promise<Transaction> {
    const client = await this.client();
    const tx = await client.creator.claimCreatorTradingFee({ creator: p.creator, payer: p.creator, pool: p.poolId, maxBaseAmount: new BN(0), maxQuoteAmount: new BN(p.maxQuote.toString()) });
    const { blockhash } = await this.connection.getLatestBlockhash("confirmed");
    tx.feePayer = p.creator;
    tx.recentBlockhash = blockhash;
    return tx;
  }

  /** Graduation crank (permissionless): move the curve into a DAMM v2 pool. */
  async migrateTx(p: { payer: PublicKey; poolId: PublicKey; dammConfig: PublicKey }) {
    const client = await this.client();
    return client.migration.migrateToDammV2({ payer: p.payer, pool: p.poolId, dammConfig: p.dammConfig });
  }
}
