/**
 * One-off, idempotent copy of the legacy Vercel Blob JSON documents into
 * Postgres. Safe to run repeatedly (every insert is ON CONFLICT DO NOTHING),
 * so it can be re-run after the Postgres-backed code is deployed to pick up
 * anything written to Blob in between.
 *
 *   npm run db:migrate-blob            # requires BLOB_READ_WRITE_TOKEN + DATABASE_URL
 *   npm run db:migrate-blob -- --dry   # read + report only
 *
 * The Blob documents are left in place; delete them by hand once the
 * migration is verified in production.
 */

import { list } from "@vercel/blob";
import { sql } from "drizzle-orm";
import { getDb, schema } from "../lib/db/client";
import type { Launch } from "../lib/launches";
import type { Report } from "../lib/reports";

interface LegacyCreditEntry {
  credits: number;
  deposits: string[];
}

const DRY = process.argv.includes("--dry");

async function readBlobJson<T>(path: string, fallback: T): Promise<T> {
  const { blobs } = await list({ prefix: path, limit: 1 });
  if (!blobs.length) return fallback;
  const res = await fetch(blobs[0].url, { cache: "no-store" });
  if (!res.ok) throw new Error(`${path}: HTTP ${res.status}`);
  return (await res.json()) as T;
}

/** Legacy rows can be slightly malformed; normalise before inserting. */
export function launchToRow(l: Launch): typeof schema.tokens.$inferInsert {
  return {
    mint: l.mint,
    kind: "mint",
    network: l.network === "devnet" ? "devnet" : "mainnet-beta",
    creator: l.creator,
    name: l.name,
    symbol: l.symbol,
    image: l.image,
    description: l.description ?? null,
    supply: l.supply ?? null,
    decimals: l.decimals ?? null,
    website: l.website ?? null,
    twitter: l.twitter ?? null,
    telegram: l.telegram ?? null,
    createdAt: new Date(l.createdAt),
  };
}

export function reportToRow(r: Report): typeof schema.reports.$inferInsert {
  return {
    id: r.id,
    category: r.category === "question" ? "question" : "bug",
    message: r.message,
    email: r.email ?? null,
    wallet: r.wallet ?? null,
    status: r.status === "resolved" ? "resolved" : "open",
    createdAt: new Date(r.createdAt),
  };
}

export function creditsToRows(store: Record<string, LegacyCreditEntry>): {
  balances: (typeof schema.credits.$inferInsert)[];
  deposits: (typeof schema.creditDeposits.$inferInsert)[];
} {
  const balances: (typeof schema.credits.$inferInsert)[] = [];
  const deposits: (typeof schema.creditDeposits.$inferInsert)[] = [];
  for (const [wallet, entry] of Object.entries(store)) {
    balances.push({ wallet, credits: Math.max(0, Math.trunc(entry.credits)) });
    for (const signature of entry.deposits ?? []) {
      deposits.push({ signature, wallet });
    }
  }
  return { balances, deposits };
}

async function main() {
  if (!process.env.BLOB_READ_WRITE_TOKEN) {
    throw new Error("BLOB_READ_WRITE_TOKEN is not set");
  }
  const [launches, reports, credits] = await Promise.all([
    readBlobJson<Launch[]>("launches/launches.json", []),
    readBlobJson<Report[]>("reports/reports.json", []),
    readBlobJson<Record<string, LegacyCreditEntry>>("credits/credits.json", {}),
  ]);
  const { balances, deposits } = creditsToRows(credits);
  console.log(
    `blob: ${launches.length} launches, ${reports.length} reports, ` +
      `${balances.length} credit wallets, ${deposits.length} deposits`
  );
  if (DRY) return;

  const db = getDb();
  let insertedTokens = 0;
  for (const chunk of chunks(launches.map(launchToRow), 200)) {
    const r = await db
      .insert(schema.tokens)
      .values(chunk)
      .onConflictDoNothing({ target: schema.tokens.mint })
      .returning({ mint: schema.tokens.mint });
    insertedTokens += r.length;
  }
  let insertedReports = 0;
  for (const chunk of chunks(reports.map(reportToRow), 200)) {
    const r = await db
      .insert(schema.reports)
      .values(chunk)
      .onConflictDoNothing({ target: schema.reports.id })
      .returning({ id: schema.reports.id });
    insertedReports += r.length;
  }
  // Balances: insert new wallets only. A wallet that already exists in
  // Postgres has been live-updated since the cut-over, so the Blob value is
  // stale and must not overwrite it.
  let insertedWallets = 0;
  if (balances.length) {
    const r = await db
      .insert(schema.credits)
      .values(balances)
      .onConflictDoNothing({ target: schema.credits.wallet })
      .returning({ wallet: schema.credits.wallet });
    insertedWallets = r.length;
  }
  let insertedDeposits = 0;
  if (deposits.length) {
    const r = await db
      .insert(schema.creditDeposits)
      .values(deposits)
      .onConflictDoNothing({ target: schema.creditDeposits.signature })
      .returning({ signature: schema.creditDeposits.signature });
    insertedDeposits = r.length;
  }

  const [{ tokens }] = await db
    .select({ tokens: sql<number>`count(*)::int` })
    .from(schema.tokens);
  console.log(
    `inserted: ${insertedTokens} tokens, ${insertedReports} reports, ` +
      `${insertedWallets} credit wallets, ${insertedDeposits} deposits; ` +
      `tokens table now holds ${tokens} rows`
  );
}

function* chunks<T>(arr: T[], size: number): Generator<T[]> {
  for (let i = 0; i < arr.length; i += size) yield arr.slice(i, i + size);
}

// Only run when executed directly (the transform helpers are unit-tested).
if (process.argv[1] && /migrate-blob-to-postgres/.test(process.argv[1])) {
  main()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
