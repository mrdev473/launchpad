/**
 * Postgres schema (Drizzle). Replaces the JSON documents that used to live
 * in Vercel Blob (launches.json, credits.json, reports.json).
 *
 * Migrations are generated from this file with `npm run db:generate` and
 * applied with `npm run db:migrate` — never edit the database by hand.
 */

import {
  bigint,
  index,
  integer,
  pgTable,
  text,
  timestamp,
} from "drizzle-orm/pg-core";

/**
 * Every token that went through CoinBlast. `kind` distinguishes the simple
 * mint tool ("mint") from bonding-curve launches ("curve", Phase 1). Curve
 * launches get their live state (reserves, price, market cap …) in later
 * migrations; this table only carries what the mint tool records today.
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
  },
  (t) => [
    index("tokens_created_at_idx").on(t.createdAt),
    index("tokens_creator_idx").on(t.creator),
    index("tokens_network_kind_idx").on(t.network, t.kind),
  ]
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
