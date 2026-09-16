/**
 * Postgres schema (Drizzle). Replaces the JSON documents that used to live
 * in Vercel Blob (launches.json, credits.json, reports.json).
 *
 * Migrations are generated from this file with `npm run db:generate` and
 * applied with `npm run db:migrate` — never edit the database by hand.
 */

import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  doublePrecision,
  index,
  integer,
  pgTable,
  text,
  timestamp,
} from "drizzle-orm/pg-core";

/**
 * Every token that went through CoinFast. `kind` distinguishes the simple
 * mint tool ("mint") from bonding-curve launches ("curve"). Curve rows carry
 * the pool identity plus a live-state block that the indexer/rollup jobs
 * keep fresh (all nullable for mint rows and for curve rows not indexed yet).
 */
export const tokens = pgTable(
  "tokens",
  {
    mint: text("mint").primaryKey(),
    kind: text("kind").notNull().default("mint"),
    network: text("network").notNull(),
    creator: text("creator").notNull(),
    name: text("name").notNull(),
    symbol: text("symbol").notNull(),
    image: text("image").notNull(),
    description: text("description"),
    /** Human-readable supply as a decimal string (u64 does not fit a JS number). */
    supply: text("supply"),
    decimals: integer("decimals"),
    website: text("website"),
    twitter: text("twitter"),
    telegram: text("telegram"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull(),

    // ── Curve launches only ──────────────────────────────────────────────
    /** "launchlab" | "dbc" */
    provider: text("provider"),
    poolId: text("pool_id"),
    /** Quote mint the curve trades against (WSOL, USDC, an xStock, …). */
    quoteMint: text("quote_mint"),
    quoteDecimals: integer("quote_decimals"),
    quoteSymbol: text("quote_symbol"),
    /** "live" | "migrating" | "graduated" | "delisted" */
    status: text("status"),
    createdSig: text("created_sig"),
    graduatedAt: timestamp("graduated_at", { withTimezone: true }),
    dexPoolId: text("dex_pool_id"),
    feeKeyNft: text("fee_key_nft"),
    // Live state written by the indexer / rollups (raw units as strings).
    virtualA: text("virtual_a"),
    virtualB: text("virtual_b"),
    realA: text("real_a"),
    realB: text("real_b"),
    priceQuote: doublePrecision("price_quote"),
    priceUsd: doublePrecision("price_usd"),
    marketCapUsd: doublePrecision("market_cap_usd"),
    raisedQuote: doublePrecision("raised_quote"),
    progressBps: integer("progress_bps"),
    volume24hUsd: doublePrecision("volume_24h_usd"),
    trades24h: integer("trades_24h"),
    /** Trailing hour, for the "hot right now" row. */
    volume1hUsd: doublePrecision("volume_1h_usd"),
    trades1h: integer("trades_1h"),
    holders: integer("holders"),
    lastTradeAt: timestamp("last_trade_at", { withTimezone: true }),
    creatorFeesClaimed: text("creator_fees_claimed"),
    flagged: boolean("flagged").notNull().default(false),
    flagReason: text("flag_reason"),
    /** The wallet that signed the on-chain pool creation. For server-side
     *  launches this is our launcher wallet, while `creator` stays the user. */
    onchainCreator: text("onchain_creator"),
    /** Price change over the trailing 24 h, percent (rollup job). */
    priceChange24hPct: doublePrecision("price_change_24h_pct"),
    /** Up to 48 sampled closes over the trailing 24 h, JSON array (rollup job). */
    sparkline: text("sparkline"),

    // ── Chain (Solana curve vs Robinhood / Uniswap v4) ───────────────────
    /** "solana" | "robinhood" */
    chain: text("chain").notNull().default("solana"),
    chainId: integer("chain_id"),
    /** EVM: launch tx hash + block; `mint` holds the 0x token address. */
    createTxHash: text("create_tx_hash"),
    createdBlock: bigint("created_block", { mode: "bigint" }),
    /** Uniswap v4 position NFT of the creator's liquidity, and its lock. */
    positionTokenId: text("position_token_id"),
    lockContract: text("lock_contract"),
    lockedUntil: timestamp("locked_until", { withTimezone: true }),
    liquidityUsd: doublePrecision("liquidity_usd"),
    /** DexScreener pair address for market data. */
    pairAddress: text("pair_address"),
    /** LP fee of the pool in pips (1e6 = 100%). */
    lpFee: integer("lp_fee"),
  },
  (t) => [
    index("tokens_created_at_idx").on(t.createdAt),
    index("tokens_creator_idx").on(t.creator),
    index("tokens_network_kind_idx").on(t.network, t.kind),
    index("tokens_pool_id_idx").on(t.poolId),
    index("tokens_market_cap_idx").on(t.marketCapUsd),
    index("tokens_volume_24h_idx").on(t.volume24hUsd),
    index("tokens_chain_created_idx").on(t.chain, t.createdAt),
  ]
);

/**
 * Server-side curve launches (StonkFun pattern): the user pays one plain SOL
 * transfer, our launcher wallet creates the pool + first buy and forwards
 * the tokens. Every step is recorded here so a failure can be refunded and
 * nothing is ever created twice.
 */
export const launches = pgTable(
  "launches",
  {
    id: text("id").primaryKey(),
    network: text("network").notNull(),
    creator: text("creator").notNull(),
    name: text("name").notNull(),
    symbol: text("symbol").notNull(),
    uri: text("uri").notNull(),
    image: text("image").notNull(),
    description: text("description"),
    website: text("website"),
    twitter: text("twitter"),
    telegram: text("telegram"),
    firstBuyLamports: bigint("first_buy_lamports", { mode: "bigint" }).notNull(),
    /** Quote asset chosen in the wizard (WSOL when absent). */
    quoteMint: text("quote_mint"),
    costLamports: bigint("cost_lamports", { mode: "bigint" }).notNull(),
    /** awaiting_payment | paid | creating | done | failed | refunded */
    status: text("status").notNull().default("awaiting_payment"),
    paymentSig: text("payment_sig").unique(),
    mint: text("mint"),
    poolId: text("pool_id"),
    createSig: text("create_sig"),
    transferSig: text("transfer_sig"),
    refundSig: text("refund_sig"),
    error: text("error"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("launches_creator_idx").on(t.creator), index("launches_status_idx").on(t.status)]
);

/** Every on-chain fee claim by our wallets (platform vault, LP harvest, …). */
export const feeClaims = pgTable(
  "fee_claims",
  {
    id: text("id").primaryKey(),
    /** curve_platform | cpmm_lp | creator_curve */
    source: text("source").notNull(),
    network: text("network").notNull(),
    wallet: text("wallet").notNull(),
    quoteMint: text("quote_mint").notNull(),
    /** Raw units (lamports for SOL). */
    amount: bigint("amount", { mode: "bigint" }).notNull(),
    amountUsd: doublePrecision("amount_usd"),
    signature: text("signature").notNull().unique(),
    claimedAt: timestamp("claimed_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("fee_claims_claimed_at_idx").on(t.claimedAt), index("fee_claims_source_idx").on(t.source)]
);

/** Sweeps from hot wallets to the treasury (and any other treasury moves). */
export const treasuryTransfers = pgTable(
  "treasury_transfers",
  {
    id: text("id").primaryKey(),
    network: text("network").notNull(),
    fromWallet: text("from_wallet").notNull(),
    toWallet: text("to_wallet").notNull(),
    mint: text("mint").notNull(),
    amount: bigint("amount", { mode: "bigint" }).notNull(),
    amountUsd: doublePrecision("amount_usd"),
    signature: text("signature").notNull().unique(),
    purpose: text("purpose").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("treasury_transfers_created_at_idx").on(t.createdAt)]
);

/** Creator fee payouts (server-launched coins accrue in the launcher's vault). */
export const creatorPayouts = pgTable(
  "creator_payouts",
  {
    id: text("id").primaryKey(),
    network: text("network").notNull(),
    creator: text("creator").notNull(),
    mint: text("mint").notNull(),
    amount: bigint("amount", { mode: "bigint" }).notNull(),
    amountUsd: doublePrecision("amount_usd"),
    signature: text("signature").notNull(),
    periodStart: timestamp("period_start", { withTimezone: true }).notNull(),
    periodEnd: timestamp("period_end", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("creator_payouts_creator_idx").on(t.creator), index("creator_payouts_mint_idx").on(t.mint)]
);

/** Unpaid dust carried between payout runs, per creator. */
export const creatorBalances = pgTable("creator_balances", {
  creator: text("creator").primaryKey(),
  accrued: bigint("accrued", { mode: "bigint" }).notNull().default(sql`0`),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Small key/value state for jobs (e.g. the last payout window end). */
export const jobState = pgTable("job_state", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/** One row per background job run, for the admin "jobs" panel. */
export const jobRuns = pgTable(
  "job_runs",
  {
    id: text("id").primaryKey(),
    job: text("job").notNull(),
    startedAt: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
    ok: boolean("ok"),
    error: text("error"),
    stats: text("stats"),
  },
  (t) => [index("job_runs_job_started_idx").on(t.job, t.startedAt)]
);

/** AI-generation credit balance per wallet. */
export const credits = pgTable("credits", {
  wallet: text("wallet").primaryKey(),
  credits: integer("credits").notNull().default(0),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

/**
 * Claimed deposit signatures. The primary key is the replay protection: a
 * signature can only ever be claimed once, by anyone.
 */
export const creditDeposits = pgTable(
  "credit_deposits",
  {
    signature: text("signature").primaryKey(),
    wallet: text("wallet").notNull(),
    lamports: bigint("lamports", { mode: "bigint" }),
    claimedAt: timestamp("claimed_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [index("credit_deposits_wallet_idx").on(t.wallet)]
);

/** User-submitted bug reports and questions (admin dashboard). */
export const reports = pgTable(
  "reports",
  {
    id: text("id").primaryKey(),
    category: text("category").notNull(),
    message: text("message").notNull(),
    email: text("email"),
    wallet: text("wallet"),
    status: text("status").notNull().default("open"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
  },
  (t) => [index("reports_created_at_idx").on(t.createdAt)]
);

/**
 * Admin alerts sent to Telegram. One row per condition key ("job-failed:claim-fees",
 * "wallet-low:Claimer", "launch-stuck:<id>", "report:<id>"). Active while
 * resolved_at is null; the alerts job sends once when a key appears, reminds
 * daily while it stays, and sends a recovery message when it clears.
 */
export const alerts = pgTable(
  "alerts",
  {
    key: text("key").primaryKey(),
    message: text("message").notNull(),
    firstSeenAt: timestamp("first_seen_at", { withTimezone: true }).notNull().defaultNow(),
    lastSentAt: timestamp("last_sent_at", { withTimezone: true }),
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
  },
  (t) => [index("alerts_resolved_idx").on(t.resolvedAt)]
);
