/**
 * The alerts job: looks for things that need a human, remembers what it has
 * already said, and messages Telegram only on change.
 *
 *  - a job's latest run failed, never finished, or the job has not run for
 *    three times its schedule
 *  - a hot wallet is below its floor
 *  - a paid launch is stuck or failed without a refund
 *  - a new bug report or question came in (one-shot)
 *
 * State lives in the `alerts` table keyed by condition. A key that appears is
 * sent once, reminded every 24 h while it stays, and gets a recovery message
 * when it clears. One-shot keys (reports) are stored already resolved.
 */

import { randomUUID } from "crypto";
import { desc, eq, gte, isNull, sql } from "drizzle-orm";
import { LAMPORTS_PER_SOL } from "@solana/web3.js";
import { getDb, schema } from "@/lib/db/client";
import { hotWallets } from "@/lib/admin-data";
import { esc, sendTelegram, telegramConfigured } from "@/lib/alerts/telegram";

const MIN = 60_000;
const HOUR = 60 * MIN;
const REMIND_EVERY = 24 * HOUR;
const STUCK_AFTER = 30 * MIN;

/** How often each recorded job is scheduled (vercel.json); stale past 3× this. */
const JOB_EVERY: Record<string, number> = {
  "claim-fees": 15 * MIN,
  "creator-payouts": 6 * HOUR,
  "harvest-lp": 6 * HOUR,
  "evm-index": MIN,
  "evm-market": 2 * MIN,
  alerts: 15 * MIN,
};

const JOB_LABEL: Record<string, string> = {
  "claim-fees": "Claim platform fees",
  "creator-payouts": "Pay creators",
  "harvest-lp": "Harvest graduated pools",
  "evm-index": "Robinhood: index coins",
  "evm-market": "Robinhood: refresh prices",
  alerts: "Alerts",
};

export interface Condition {
  key: string;
  message: string;
  /** Send once and forget; no reminders, no recovery message. */
  oneShot?: boolean;
}

export interface AlertStats {
  conditions: number;
  sent: number;
  resolved: number;
  reminded: number;
  telegram: boolean;
  errors: string[];
  ms: number;
}

const site = () => process.env.NEXT_PUBLIC_SITE_URL ?? "https://coinfast.fun";

/** Everything wrong right now. Pure read; safe to call from the admin page too. */
export async function findConditions(now = Date.now()): Promise<Condition[]> {
  const db = getDb();
  const out: Condition[] = [];

  // Jobs: latest run per job.
  const runs = await db.select().from(schema.jobRuns).orderBy(desc(schema.jobRuns.startedAt)).limit(60);
  const latest = new Map<string, (typeof runs)[number]>();
  for (const r of runs) if (!latest.has(r.job)) latest.set(r.job, r);
  for (const [job, r] of latest) {
    if (job === "alerts") continue;
    const label = JOB_LABEL[job] ?? job;
    const age = now - r.startedAt.getTime();
    if (r.ok === false) {
      out.push({ key: `job-failed:${job}`, message: `❌ <b>${esc(label)}</b> failed${r.error ? `: <code>${esc(r.error.slice(0, 300))}</code>` : ""}` });
    } else if (r.ok === null && age > STUCK_AFTER) {
      out.push({ key: `job-failed:${job}`, message: `❌ <b>${esc(label)}</b> started ${Math.round(age / MIN)} min ago and never finished` });
    }
    const every = JOB_EVERY[job];
    if (every && age > 3 * every) {
      out.push({ key: `job-stale:${job}`, message: `⏰ <b>${esc(label)}</b> has not run for ${age > 2 * HOUR ? `${Math.round(age / HOUR)} h` : `${Math.round(age / MIN)} min`} (expected every ${every >= HOUR ? `${every / HOUR} h` : `${every / MIN} min`})` });
    }
  }

  // Hot wallets.
  try {
    for (const w of await hotWallets()) {
      if (w.sol < w.low) {
        out.push({ key: `wallet-low:${w.name}`, message: `🪫 <b>${esc(w.name)} wallet</b> is low: ${w.sol.toFixed(4)} SOL (floor ${w.low}). Send at least ${w.low} SOL to <code>${w.address}</code>` });
      }
    }
  } catch (e) {
    out.push({ key: "wallet-check-failed", message: `⚠️ Could not read hot wallet balances: ${esc(e instanceof Error ? e.message : String(e))}` });
  }

  // Launches: paid but stuck, or failed without a refund.
  const launches = await db
    .select()
    .from(schema.launches)
    .where(sql`${schema.launches.status} in ('paid', 'creating', 'failed') and ${schema.launches.createdAt} >= ${new Date(now - 7 * 24 * HOUR)}`)
    .orderBy(desc(schema.launches.createdAt))
    .limit(50);
  for (const l of launches) {
    const age = now - l.createdAt.getTime();
    const cost = (Number(l.costLamports) / LAMPORTS_PER_SOL).toFixed(3);
    if (l.status === "failed" && !l.refundSig) {
      out.push({ key: `launch-failed:${l.id}`, message: `💸 Launch of <b>${esc(l.name)}</b> ($${esc(l.symbol)}) failed and the creator was not refunded (${cost} SOL). ${l.error ? `<code>${esc(l.error.slice(0, 200))}</code> ` : ""}${site()}/admin/coins` });
    } else if ((l.status === "paid" || l.status === "creating") && age > STUCK_AFTER) {
      out.push({ key: `launch-stuck:${l.id}`, message: `🕒 Launch of <b>${esc(l.name)}</b> ($${esc(l.symbol)}) is stuck in "${l.status}" for ${Math.round(age / MIN)} min (${cost} SOL paid). ${site()}/admin/coins` });
    }
  }

  // New reports in the last day (one-shot).
  const reports = await db.select().from(schema.reports).where(gte(schema.reports.createdAt, new Date(now - 24 * HOUR))).orderBy(desc(schema.reports.createdAt)).limit(20);
  for (const r of reports) {
    out.push({
      key: `report:${r.id}`,
      oneShot: true,
      message: `${r.category === "bug" ? "🐛 New bug report" : "❓ New question"}: ${esc(r.message.slice(0, 400))}${r.email ? `\nfrom ${esc(r.email)}` : ""}${r.wallet ? `\nwallet ${esc(r.wallet)}` : ""}\n${site()}/admin/reports`,
    });
  }

  return out;
}

/** Runs one check, updates the alerts table, sends what changed. Records itself in job_runs. */
export async function runAlertCheck(): Promise<AlertStats> {
  const started = Date.now();
  const db = getDb();
  const runId = randomUUID();
  await db.insert(schema.jobRuns).values({ id: runId, job: "alerts" });
  const stats: AlertStats = { conditions: 0, sent: 0, resolved: 0, reminded: 0, telegram: telegramConfigured(), errors: [], ms: 0 };
  try {
    const now = new Date(started);
    const conditions = await findConditions(started);
    stats.conditions = conditions.length;
    const known = await db.select().from(schema.alerts);
    const knownBy = new Map(known.map((a) => [a.key, a]));
    const current = new Set(conditions.map((c) => c.key));

    const send = async (text: string) => {
      if (!stats.telegram) return false;
      try {
        await sendTelegram(text);
        return true;
      } catch (e) {
        stats.errors.push(e instanceof Error ? e.message : String(e));
        return false;
      }
    };

    for (const c of conditions) {
      const row = knownBy.get(c.key);
      if (c.oneShot) {
        if (row) continue;
        const ok = await send(c.message);
        await db.insert(schema.alerts).values({ key: c.key, message: c.message, lastSentAt: ok ? now : null, resolvedAt: now }).onConflictDoNothing();
        if (ok) stats.sent++;
        continue;
      }
      if (!row || row.resolvedAt) {
        const ok = await send(c.message);
        await db
          .insert(schema.alerts)
          .values({ key: c.key, message: c.message, firstSeenAt: now, lastSentAt: ok ? now : null, resolvedAt: null })
          .onConflictDoUpdate({ target: schema.alerts.key, set: { message: c.message, firstSeenAt: now, lastSentAt: ok ? now : null, resolvedAt: null } });
        if (ok) stats.sent++;
      } else if (!row.lastSentAt || started - row.lastSentAt.getTime() > REMIND_EVERY) {
        // Never delivered (Telegram was off) → send it fresh; delivered a day ago → remind.
        const ok = await send(row.lastSentAt ? `🔁 Still open since ${row.firstSeenAt.toISOString().slice(0, 16).replace("T", " ")} UTC\n${c.message}` : c.message);
        if (ok) {
          stats.reminded++;
          await db.update(schema.alerts).set({ message: c.message, lastSentAt: now }).where(eq(schema.alerts.key, c.key));
        }
      } else if (row.message !== c.message) {
        await db.update(schema.alerts).set({ message: c.message }).where(eq(schema.alerts.key, c.key));
      }
    }

    for (const row of known) {
      if (row.resolvedAt || current.has(row.key)) continue;
      await db.update(schema.alerts).set({ resolvedAt: now }).where(eq(schema.alerts.key, row.key));
      stats.resolved++;
      if (row.lastSentAt) await send(`✅ Resolved: ${row.message}`);
    }

    stats.ms = Date.now() - started;
    await db.update(schema.jobRuns).set({ finishedAt: new Date(), ok: stats.errors.length === 0, error: stats.errors[0] ?? null, stats: JSON.stringify(stats) }).where(eq(schema.jobRuns.id, runId));
    return stats;
  } catch (e) {
    await db.update(schema.jobRuns).set({ finishedAt: new Date(), ok: false, error: String(e instanceof Error ? e.message : e).slice(0, 500) }).where(eq(schema.jobRuns.id, runId));
    throw e;
  }
}

/** Open alerts for the admin page, newest first. */
export async function activeAlerts() {
  const rows = await getDb().select().from(schema.alerts).where(isNull(schema.alerts.resolvedAt)).orderBy(desc(schema.alerts.firstSeenAt)).limit(50);
  return rows.map((r) => ({ key: r.key, message: r.message, firstSeenAt: r.firstSeenAt.getTime(), lastSentAt: r.lastSentAt?.getTime() ?? null }));
}
