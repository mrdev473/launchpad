/**
 * The bonding-curve program behind CoinFast, abstracted so Phase 2 can add
 * Meteora DBC next to Raydium LaunchLab. Every method that moves money
 * returns UNSIGNED transactions: the browser hands them to the user's wallet
 * (see lib/send.ts). Nothing here ever holds a private key.
 */

import type { Connection, Keypair, PublicKey, Transaction, VersionedTransaction } from "@solana/web3.js";
import type { CurveFeeRates, CurvePoolState } from "./math";

export type CurveProviderId = "launchlab" | "dbc";

export interface CurvePoolSnapshot {
  provider: CurveProviderId;
  poolId: string;
  mint: string;
  quoteMint: string;
  creator: string;
  state: CurvePoolState;
  fees: CurveFeeRates;
  /** Program-level ids the UI/indexer may need (config, platform, vaults). */
  configId: string;
  platformId: string;
  vaultA: string;
  vaultB: string;
  /** Present once graduated. */
  dexPoolId?: string;
}

export interface CreatePoolParams {
  connection: Connection;
  /** The wallet that pays, becomes the creator, and receives the first buy. */
  owner: PublicKey;
  name: string;
  symbol: string;
  /** Off-chain metadata JSON URI (image, description, socials). */
  uri: string;
  /** Optional creator first buy in raw quote units (lamports). 0 = none. */
  firstBuyQuote: bigint;
  slippageBps: number;
  /** Quote asset the curve trades against (WSOL when omitted). */
  quote?: { mint: PublicKey; decimals: number; program: PublicKey };
  /** Graduation target in raw quote units (the SOL default when omitted). */
  totalFundRaising?: bigint;
}

export interface CreatePoolResult {
  /** One or more transactions to sign in order (create, then optional buy).
   *  The creation tx has two signers (wallet + new mint), so it is a LEGACY
   *  transaction with fee payer + blockhash set — see docs/phantom-signing.md. */
  transactions: Transaction[];
  /** Extra signers per transaction index (the new mint keypair on the first). */
  extraSigners: Keypair[][];
  mint: PublicKey;
  poolId: PublicKey;
}

export interface TradeParams {
  connection: Connection;
  owner: PublicKey;
  mint: PublicKey;
  /** Raw units: lamports for a buy, token base units for a sell. */
  amountIn: bigint;
  /** Minimum out in raw units (from lib/curve/math with slippage applied). */
  minAmountOut: bigint;
  /** Snapshot the quote was computed from, so the tx matches the UI. */
  pool?: CurvePoolSnapshot;
  /** Quote asset of the pool (WSOL when omitted). */
  quote?: { mint: PublicKey; program: PublicKey };
}

export interface TradeResult {
  transaction: VersionedTransaction;
}

export interface ClaimCreatorFeeParams {
  connection: Connection;
  /** The creator wallet. */
  owner: PublicKey;
}

export interface CurveProvider {
  readonly id: CurveProviderId;
  /** Deterministic pool address for a token mint. */
  poolIdForMint(mint: PublicKey): PublicKey;
  readPool(connection: Connection, poolId: PublicKey): Promise<CurvePoolSnapshot | null>;
  createPoolTx(p: CreatePoolParams): Promise<CreatePoolResult>;
  buyTx(p: TradeParams): Promise<TradeResult>;
  sellTx(p: TradeParams): Promise<TradeResult>;
  /** Claims all of the creator's accrued fees (SOL) across their pools. */
  claimCreatorFeeTx(p: ClaimCreatorFeeParams): Promise<TradeResult>;
}
