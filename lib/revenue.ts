/**
 * Revenue summaries for the admin dashboard. Every amount is converted from
 * raw units with the quote's own decimals and grouped per currency, so a
 * USDC or xStock claim is never shown as SOL.
 */

import { desc, eq, ne, sql } from "drizzle-orm";
import { getDb, schema } from "@/lib/db/client";
import { SOL_MINT } from "@/lib/quotes/list";
import { quoteInfo, sortMoney, toUi } from "@/lib/quotes/lookup";

export interface Money {
  symbol: string;
  amount: number;
  /** Dollar value at claim / payout time (0 when unknown). */
  usd: number;
}

export type Windows = "day" | "week" | "month" | "lifetime";

export interface RevenueSummary {
  /** Platform fees we keep (curve + graduated pools), per currency, SOL first. */
  earned: Record<Windows, Money[]>;
  /** Swept to the treasury, lifetime, per currency. */
  swept: Money[];
  sweptSolLifetime: number;
  /** Paid out to creators, lifetime, per currency. */
  creatorPaid: Money[];
  claims: { signature: string; source: string; symbol: string; amount: number; amountUsd: number | null; at: number }[];
  sweeps: { signature: string; symbol: string; amount: number; at: number }[];
  lastRuns: JobRun[];
  creatorPayouts: { creator: string; mint: string; symbol: string; amount: number; signature: string; at: number }[];
}

export interface JobRun {
  job: string;
  ok: boolean | null;
  at: number;
  error: string | null;
  stats: string | null;
}

const DAY_MS = 86_400_000;

/** Adds up `earned` across currencies in dollars. */
export function sumUsd(rows: Money[]): number {
  return rows.reduce((s, r) => s + r.usd, 0);
}

/** The SOL row of a per-currency list (zero when there is none). */
export function solOf(rows: Money[]): Money {
  return rows.find((r) => r.symbol === "SOL") ?? { symbol: "SOL", amount: 0, usd: 0 };
}

export async function getRevenueSummary(): Promise<RevenueSummary> {
  const db = getDb();
  const now = Date.now();
  const fc = schema.feeClaims;
  const cp = schema.creatorPayouts;
  const t = schema.tokens;
  const since = (days: number) => new Date(now - days * DAY_MS);
  const win = (d: Date) => sql<string>`coalesce(sum(${fc.amount}) filter (where ${fc.claimedAt} >= ${d}), 0)::text`;
  const winUsd = (d: Date) => sql<number>`coalesce(sum(${fc.amountUsd}) filter (where ${fc.claimedAt} >= ${d}), 0)`;

  const [earnedRows, sweptRows, claims, sweeps, runs, paidRows, payouts] = await Promise.all([
    // The creator vault claim is money that goes out again, not ours.
    db
      .select({
        quoteMint: fc.quoteMint,
        day: win(since(1)),
        dayUsd: winUsd(since(1)),
        week: win(since(7)),
        weekUsd: winUsd(since(7)),
        month: win(since(30)),
        monthUsd: winUsd(since(30)),
        lifetime: sql<string>`coalesce(sum(${fc.amount}), 0)::text`,
        lifetimeUsd: sql<number>`coalesce(sum(${fc.amountUsd}), 0)`,
      })
      .from(fc)
      .where(ne(fc.source, "creator_curve"))
      .groupBy(fc.quoteMint),
    db
      .select({ mint: schema.treasuryTransfers.mint, raw: sql<string>`coalesce(sum(${schema.treasuryTransfers.amount}), 0)::text`, usd: sql<number>`coalesce(sum(${schema.treasuryTransfers.amountUsd}), 0)` })
      .from(schema.treasuryTransfers)
      .groupBy(schema.treasuryTransfers.mint),
    db.select().from(fc).orderBy(desc(fc.claimedAt)).limit(12),
    db.select().from(schema.treasuryTransfers).orderBy(desc(schema.treasuryTransfers.createdAt)).limit(10),
    db.select().from(schema.jobRuns).orderBy(desc(schema.jobRuns.startedAt)).limit(40),
    // A payout row stores the coin mint; its currency is the coin's quote (SOL when unset).
    db
      .select({
        quoteMint: sql<string | null>`${t.quoteMint}`,
        raw: sql<string>`coalesce(sum(${cp.amount}), 0)::text`,
        usd: sql<number>`coalesce(sum(${cp.amountUsd}), 0)`,
      })
      .from(cp)
      .leftJoin(t, eq(t.mint, cp.mint))
      .groupBy(t.quoteMint),
    db
      .select({ creator: cp.creator, mint: cp.mint, amount: cp.amount, signature: cp.signature, createdAt: cp.createdAt, quoteMint: t.quoteMint })
      .from(cp)
      .leftJoin(t, eq(t.mint, cp.mint))
      .orderBy(desc(cp.createdAt))
      .limit(12),
  ]);

  const perWindow = (w: Windows): Money[] =>
    sortMoney(
      earnedRows
        .map((r) => {
          const q = quoteInfo(r.quoteMint);
          const raw = w === "day" ? r.day : w === "week" ? r.week : w === "month" ? r.month : r.lifetime;
          const usd = w === "day" ? r.dayUsd : w === "week" ? r.weekUsd : w === "month" ? r.monthUsd : r.lifetimeUsd;
          return { symbol: q.symbol, amount: toUi(raw, q.decimals), usd: Number(usd) };
        })
        .filter((m) => m.amount > 0 || m.symbol === "SOL")
    );
  const earned: Record<Windows, Money[]> = { day: perWindow("day"), week: perWindow("week"), month: perWindow("month"), lifetime: perWindow("lifetime") };
  for (const w of Object.keys(earned) as Windows[]) if (!earned[w].some((m) => m.symbol === "SOL")) earned[w].unshift({ symbol: "SOL", amount: 0, usd: 0 });

  const swept = sortMoney(
    sweptRows.map((r) => {
      const q = quoteInfo(r.mint);
      return { symbol: q.symbol, amount: toUi(r.raw, q.decimals), usd: Number(r.usd) };
    })
  );

  return {
    earned,
    swept,
    sweptSolLifetime: solOf(swept).amount,
    creatorPaid: sortMoney(
      paidRows.map((r) => {
        const q = quoteInfo(r.quoteMint ?? SOL_MINT);
        return { symbol: q.symbol, amount: toUi(r.raw, q.decimals), usd: Number(r.usd) };
      })
    ),
    claims: claims.map((c) => {
      const q = quoteInfo(c.quoteMint);
      return { signature: c.signature, source: c.source, symbol: q.symbol, amount: toUi(c.amount, q.decimals), amountUsd: c.amountUsd, at: c.claimedAt.getTime() };
    }),
    sweeps: sweeps.map((s) => {
      const q = quoteInfo(s.mint);
      return { signature: s.signature, symbol: q.symbol, amount: toUi(s.amount, q.decimals), at: s.createdAt.getTime() };
    }),
    lastRuns: runs.map((r) => ({ job: r.job, ok: r.ok, at: r.startedAt.getTime(), error: r.error, stats: r.stats })),
    creatorPayouts: payouts.map((p) => {
      const q = quoteInfo(p.quoteMint ?? SOL_MINT);
      return { creator: p.creator, mint: p.mint, symbol: q.symbol, amount: toUi(p.amount, q.decimals), signature: p.signature, at: p.createdAt.getTime() };
    }),
  };
}

/** The most recent run of every job, newest first. */
export function latestPerJob(runs: JobRun[]): JobRun[] {
  const seen = new Map<string, JobRun>();
  for (const r of runs) if (!seen.has(r.job)) seen.set(r.job, r);
  return [...seen.values()];
}
