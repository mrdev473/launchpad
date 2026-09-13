/** Revenue summaries for the admin dashboard (and later /revenue). */

import { desc, gte, sql } from "drizzle-orm";
import { LAMPORTS_PER_SOL } from "@solana/web3.js";
import { getDb, schema } from "@/lib/db/client";

export interface RevenueSummary {
  claimedSol: { day: number; week: number; lifetime: number };
  claimedUsdLifetime: number;
  sweptSolLifetime: number;
  claims: { signature: string; source: string; amountSol: number; amountUsd: number | null; at: number }[];
  sweeps: { signature: string; amountSol: number; at: number }[];
  lastRuns: { job: string; ok: boolean | null; at: number; error: string | null; stats: string | null }[];
  creatorPaidSol: number;
  creatorPayouts: { creator: string; mint: string; amountSol: number; signature: string; at: number }[];
}

export async function getRevenueSummary(): Promise<RevenueSummary> {
  const db = getDb();
  const now = Date.now();
  const sum = async (since: Date | null) => {
    const [r] = await db
      .select({ lamports: sql<string>`coalesce(sum(${schema.feeClaims.amount}), 0)::text`, usd: sql<number>`coalesce(sum(${schema.feeClaims.amountUsd}), 0)` })
      .from(schema.feeClaims)
      .where(since ? gte(schema.feeClaims.claimedAt, since) : undefined);
    return { sol: Number(r.lamports) / LAMPORTS_PER_SOL, usd: Number(r.usd) };
  };
  const [day, week, life, [swept], claims, sweeps, runs, [creatorPaid], payouts] = await Promise.all([
    sum(new Date(now - 86_400_000)),
    sum(new Date(now - 7 * 86_400_000)),
    sum(null),
    db.select({ lamports: sql<string>`coalesce(sum(${schema.treasuryTransfers.amount}), 0)::text` }).from(schema.treasuryTransfers),
    db.select().from(schema.feeClaims).orderBy(desc(schema.feeClaims.claimedAt)).limit(10),
    db.select().from(schema.treasuryTransfers).orderBy(desc(schema.treasuryTransfers.createdAt)).limit(10),
    db.select().from(schema.jobRuns).orderBy(desc(schema.jobRuns.startedAt)).limit(8),
    db.select({ lamports: sql<string>`coalesce(sum(${schema.creatorPayouts.amount}), 0)::text` }).from(schema.creatorPayouts),
    db.select().from(schema.creatorPayouts).orderBy(desc(schema.creatorPayouts.createdAt)).limit(10),
  ]);
  return {
    claimedSol: { day: day.sol, week: week.sol, lifetime: life.sol },
    claimedUsdLifetime: life.usd,
    sweptSolLifetime: Number(swept.lamports) / LAMPORTS_PER_SOL,
    claims: claims.map((c) => ({ signature: c.signature, source: c.source, amountSol: Number(c.amount) / LAMPORTS_PER_SOL, amountUsd: c.amountUsd, at: c.claimedAt.getTime() })),
    sweeps: sweeps.map((s) => ({ signature: s.signature, amountSol: Number(s.amount) / LAMPORTS_PER_SOL, at: s.createdAt.getTime() })),
    lastRuns: runs.map((r) => ({ job: r.job, ok: r.ok, at: r.startedAt.getTime(), error: r.error, stats: r.stats })),
    creatorPaidSol: Number(creatorPaid.lamports) / LAMPORTS_PER_SOL,
    creatorPayouts: payouts.map((p) => ({ creator: p.creator, mint: p.mint, amountSol: Number(p.amount) / LAMPORTS_PER_SOL, signature: p.signature, at: p.createdAt.getTime() })),
  };
}
