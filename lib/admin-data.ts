/**
 * Admin dashboard data: money by day, implied volume, hot-wallet balances,
 * unclaimed pool fees, the coins table and launches by day. Server only.
 */

import { and, desc, eq, gte, sql } from "drizzle-orm";
import { LAMPORTS_PER_SOL, PublicKey } from "@solana/web3.js";
import { getDb, schema } from "@/lib/db/client";
import { findLockedPositions } from "@/lib/jobs/harvest-lp";
import { loadServerKeypair } from "@/lib/server/keys";
import { serverConnection } from "@/lib/server-rpc";
import { SOL_MINT } from "@/lib/quotes/list";
import { quoteInfo, toUi } from "@/lib/quotes/lookup";

const DAY_MS = 86_400_000;
/** Platform take on the curve, as a fraction of traded SOL (0.50%). */
const PLATFORM_FEE_FRACTION = Number(process.env.NEXT_PUBLIC_LAUNCHLAB_PLATFORM_FEE_BPS ?? 50) / 10_000;

export interface DaySeries {
  day: string;
  /** Platform fee claimed from SOL curves (SOL). */
  curveSol: number;
  /** Locked-pool fees harvested after graduation, SOL pools only (SOL). */
  lpSol: number;
  /** Paid out to creators of SOL coins (SOL). */
  creatorSol: number;
  /** Everything we kept that day, every currency, in dollars at claim time. */
  usd: number;
}

/** Fees per UTC day for the last `days` days, oldest first (zero-filled).
 *  SOL columns only count SOL-quoted claims; other currencies only feed `usd`. */
export async function revenueByDay(days = 30): Promise<DaySeries[]> {
  const db = getDb();
  const since = new Date(Date.now() - days * DAY_MS);
  const [claims, payouts] = await Promise.all([
    db
      .select({
        day: sql<string>`to_char(date_trunc('day', ${schema.feeClaims.claimedAt}), 'YYYY-MM-DD')`,
        source: schema.feeClaims.source,
        quoteMint: schema.feeClaims.quoteMint,
        lamports: sql<string>`sum(${schema.feeClaims.amount})::text`,
        usd: sql<number>`coalesce(sum(${schema.feeClaims.amountUsd}), 0)`,
      })
      .from(schema.feeClaims)
      .where(gte(schema.feeClaims.claimedAt, since))
      .groupBy(sql`1`, schema.feeClaims.source, schema.feeClaims.quoteMint),
    db
      .select({
        day: sql<string>`to_char(date_trunc('day', ${schema.creatorPayouts.createdAt}), 'YYYY-MM-DD')`,
        lamports: sql<string>`sum(${schema.creatorPayouts.amount})::text`,
      })
      .from(schema.creatorPayouts)
      .leftJoin(schema.tokens, eq(schema.tokens.mint, schema.creatorPayouts.mint))
      .where(and(gte(schema.creatorPayouts.createdAt, since), sql`coalesce(${schema.tokens.quoteMint}, ${SOL_MINT}) = ${SOL_MINT}`))
      .groupBy(sql`1`),
  ]);
  const map = new Map<string, DaySeries>();
  for (let i = days - 1; i >= 0; i--) {
    const day = new Date(Date.now() - i * DAY_MS).toISOString().slice(0, 10);
    map.set(day, { day, curveSol: 0, lpSol: 0, creatorSol: 0, usd: 0 });
  }
  for (const c of claims) {
    const d = map.get(c.day);
    if (!d) continue;
    // The creator vault claim is money that goes out again, not ours.
    if (c.source === "creator_curve") continue;
    d.usd += Number(c.usd);
    if (c.quoteMint !== SOL_MINT) continue;
    const sol = Number(c.lamports) / LAMPORTS_PER_SOL;
    if (c.source === "cpmm_lp") d.lpSol += sol;
    else d.curveSol += sol;
  }
  for (const p of payouts) {
    const d = map.get(p.day);
    if (d) d.creatorSol += Number(p.lamports) / LAMPORTS_PER_SOL;
  }
  return [...map.values()];
}

export interface VolumeSummary {
  /** Sum of every coin's rolling 24h volume (USD). */
  dayUsd: number;
  /** Implied from platform fees claimed in the window: dollars across every currency, SOL from SOL curves only. */
  week: { usd: number; sol: number };
  lifetime: { usd: number; sol: number };
}

/** Traded volume: 24h from the rollups; 7d / lifetime implied by fees (fee ÷ 0.50%). */
export async function volumeSummary(): Promise<VolumeSummary> {
  const db = getDb();
  const since = new Date(Date.now() - 7 * DAY_MS);
  const fc = schema.feeClaims;
  const curveFee = eq(fc.source, "curve_platform");
  const solOnly = eq(fc.quoteMint, SOL_MINT);
  const pick = {
    lamports: sql<string>`coalesce(sum(${fc.amount}) filter (where ${solOnly}), 0)::text`,
    usd: sql<number>`coalesce(sum(${fc.amountUsd}), 0)`,
  };
  const [[day], [week], [life]] = await Promise.all([
    db.select({ usd: sql<number>`coalesce(sum(${schema.tokens.volume24hUsd}), 0)` }).from(schema.tokens).where(and(eq(schema.tokens.kind, "curve"), eq(schema.tokens.flagged, false))),
    db.select(pick).from(fc).where(and(curveFee, gte(fc.claimedAt, since))),
    db.select(pick).from(fc).where(curveFee),
  ]);
  const frac = PLATFORM_FEE_FRACTION || 0.005;
  const implied = (r: { lamports: string; usd: number }) => ({ sol: Number(r.lamports) / LAMPORTS_PER_SOL / frac, usd: Number(r.usd) / frac });
  return { dayUsd: Number(day.usd), week: implied(week), lifetime: implied(life) };
}

export interface HotWallet {
  name: string;
  address: string;
  sol: number;
  /** Below this the jobs start failing for lack of fees/rent. */
  low: number;
  note: string;
}

/** Balances of the wallets the jobs sign with. */
export async function hotWallets(): Promise<HotWallet[]> {
  const wallets: Omit<HotWallet, "sol">[] = [];
  const launcher = process.env.NEXT_PUBLIC_LAUNCHER_WALLET;
  if (launcher) wallets.push({ name: "Launcher", address: launcher, low: 0.1, note: "creates coins; users pay it rent + first buy" });
  try {
    wallets.push({ name: "Claimer", address: loadServerKeypair("CLAIMER", "mainnet-beta").publicKey.toBase58(), low: 0.03, note: "claims platform fees, sweeps to treasury" });
  } catch {
    /* no claimer key here */
  }
  const harvest = process.env.HARVEST_WALLET;
  if (harvest) wallets.push({ name: "Harvest", address: harvest, low: 0.02, note: "collects graduated-pool fees" });
  if (!wallets.length) return [];
  const connection = serverConnection("mainnet-beta");
  const infos = await connection.getMultipleAccountsInfo(wallets.map((w) => new PublicKey(w.address)));
  return wallets.map((w, i) => ({ ...w, sol: (infos[i]?.lamports ?? 0) / LAMPORTS_PER_SOL }));
}

/** Fees waiting in graduated pools' locked positions (from Raydium's position API). */
export async function unclaimedPoolFees(): Promise<{ positions: number; usd: number } | null> {
  const harvest = process.env.HARVEST_WALLET;
  if (!harvest) return null;
  try {
    const positions = await findLockedPositions(serverConnection("mainnet-beta"), new PublicKey(harvest));
    let usd = 0;
    for (const p of positions.slice(0, 20)) {
      const res = await fetch(`https://dynamic-ipfs.raydium.io/lock/cpmm/position?id=${p.lockPda}`, { next: { revalidate: 300 } });
      if (!res.ok) continue;
      const data = (await res.json()) as { positionInfo?: { unclaimedFee?: { usdValue?: number } } };
      usd += data.positionInfo?.unclaimedFee?.usdValue ?? 0;
    }
    return { positions: positions.length, usd };
  } catch {
    return null;
  }
}

export interface AdminCoin {
  mint: string;
  name: string;
  symbol: string;
  image: string;
  creator: string;
  createdAt: number;
  status: string;
  flagged: boolean;
  marketCapUsd: number | null;
  volume1hUsd: number | null;
  volume24hUsd: number | null;
  trades24h: number | null;
  holders: number | null;
  progressBps: number | null;
  /** The coin's quote currency (SOL, USDC, AAPLx, …). */
  quoteSymbol: string;
  /** Paid to this coin's creator so far, in the quote currency. */
  creatorPaid: number;
  /** Our take, estimated as twice the creator's (0.50% vs 0.25%), in the quote currency. */
  ourFeesEst: number;
}

/** Every curve coin (hidden ones included) with the numbers that matter. */
export async function adminCoins(): Promise<AdminCoin[]> {
  const db = getDb();
  const [rows, paid] = await Promise.all([
    db.select().from(schema.tokens).where(eq(schema.tokens.kind, "curve")).orderBy(desc(schema.tokens.createdAt)),
    db
      .select({ mint: schema.creatorPayouts.mint, lamports: sql<string>`sum(${schema.creatorPayouts.amount})::text` })
      .from(schema.creatorPayouts)
      .groupBy(schema.creatorPayouts.mint),
  ]);
  const paidBy = new Map(paid.map((p) => [p.mint, p.lamports]));
  return rows.map((r) => {
    const q = quoteInfo(r.quoteMint);
    const creatorPaid = toUi(paidBy.get(r.mint), r.quoteDecimals ?? q.decimals);
    return {
      mint: r.mint,
      name: r.name,
      symbol: r.symbol,
      image: r.image,
      creator: r.creator,
      createdAt: r.createdAt.getTime(),
      status: r.status ?? "live",
      flagged: r.flagged,
      marketCapUsd: r.marketCapUsd,
      volume1hUsd: r.volume1hUsd,
      volume24hUsd: r.volume24hUsd,
      trades24h: r.trades24h,
      holders: r.holders,
      progressBps: r.progressBps,
      quoteSymbol: r.quoteSymbol ?? q.symbol,
      creatorPaid,
      ourFeesEst: creatorPaid * 2,
    };
  });
}

/** Curve launches per UTC day, oldest first (zero-filled). */
export async function launchesByDay(days = 30): Promise<{ day: string; count: number }[]> {
  const db = getDb();
  const since = new Date(Date.now() - days * DAY_MS);
  const rows = await db
    .select({ day: sql<string>`to_char(date_trunc('day', ${schema.tokens.createdAt}), 'YYYY-MM-DD')`, count: sql<number>`count(*)::int` })
    .from(schema.tokens)
    .where(and(eq(schema.tokens.kind, "curve"), gte(schema.tokens.createdAt, since)))
    .groupBy(sql`1`);
  const by = new Map(rows.map((r) => [r.day, r.count]));
  return Array.from({ length: days }, (_, i) => {
    const day = new Date(Date.now() - (days - 1 - i) * DAY_MS).toISOString().slice(0, 10);
    return { day, count: by.get(day) ?? 0 };
  });
}

export interface AdminCoinDetail extends AdminCoin {
  description: string | null;
  website: string | null;
  twitter: string | null;
  telegram: string | null;
  poolId: string | null;
  dexPoolId: string | null;
  createdSig: string | null;
  graduatedAt: number | null;
  priceUsd: number | null;
  raisedQuote: number | null;
  trades1h: number | null;
  lastTradeAt: number | null;
  flagReason: string | null;
  quoteDecimals: number;
  /** The wizard record that created this coin, when there is one. */
  launch: { id: string; status: string; costSol: number; paymentSig: string | null; createSig: string | null; error: string | null; at: number } | null;
  /** Payouts to the creator for this coin, newest first, in the quote currency. */
  payouts: { amount: number; amountUsd: number | null; signature: string; at: number }[];
}

/** Everything the admin knows about one coin. Null when the mint is not ours. */
export async function adminCoinDetail(mint: string): Promise<AdminCoinDetail | null> {
  const db = getDb();
  const [row] = await db.select().from(schema.tokens).where(eq(schema.tokens.mint, mint)).limit(1);
  if (!row) return null;
  const [[launch], payouts] = await Promise.all([
    db.select().from(schema.launches).where(eq(schema.launches.mint, mint)).orderBy(desc(schema.launches.createdAt)).limit(1),
    db.select().from(schema.creatorPayouts).where(eq(schema.creatorPayouts.mint, mint)).orderBy(desc(schema.creatorPayouts.createdAt)).limit(50),
  ]);
  const q = quoteInfo(row.quoteMint);
  const decimals = row.quoteDecimals ?? q.decimals;
  const creatorPaid = payouts.reduce((s, p) => s + toUi(p.amount, decimals), 0);
  return {
    mint: row.mint,
    name: row.name,
    symbol: row.symbol,
    image: row.image,
    creator: row.creator,
    createdAt: row.createdAt.getTime(),
    status: row.status ?? "live",
    flagged: row.flagged,
    marketCapUsd: row.marketCapUsd,
    volume1hUsd: row.volume1hUsd,
    volume24hUsd: row.volume24hUsd,
    trades24h: row.trades24h,
    holders: row.holders,
    progressBps: row.progressBps,
    quoteSymbol: row.quoteSymbol ?? q.symbol,
    quoteDecimals: decimals,
    creatorPaid,
    ourFeesEst: creatorPaid * 2,
    description: row.description,
    website: row.website,
    twitter: row.twitter,
    telegram: row.telegram,
    poolId: row.poolId,
    dexPoolId: row.dexPoolId,
    createdSig: row.createdSig,
    graduatedAt: row.graduatedAt?.getTime() ?? null,
    priceUsd: row.priceUsd,
    raisedQuote: row.raisedQuote,
    trades1h: row.trades1h,
    lastTradeAt: row.lastTradeAt?.getTime() ?? null,
    flagReason: row.flagReason,
    launch: launch
      ? { id: launch.id, status: launch.status, costSol: Number(launch.costLamports) / LAMPORTS_PER_SOL, paymentSig: launch.paymentSig, createSig: launch.createSig, error: launch.error, at: launch.createdAt.getTime() }
      : null,
    payouts: payouts.map((p) => ({ amount: toUi(p.amount, decimals), amountUsd: p.amountUsd, signature: p.signature, at: p.createdAt.getTime() })),
  };
}

// ── Creators ──────────────────────────────────────────────────────────────

export interface AdminCreator {
  creator: string;
  coins: number;
  /** Paid out so far in SOL (SOL coins only). */
  paidSol: number;
  /** Paid out so far across every currency, in dollars at payout time. */
  paidUsd: number;
  lastPaidAt: number | null;
  /** Earned but under the payout minimum, carried to the next run (SOL). */
  carriedSol: number;
  /** Their coins' 24h volume added up (USD). */
  volume24hUsd: number;
}

/** Every creator with a curve coin, best earners first. */
export async function adminCreators(): Promise<AdminCreator[]> {
  const db = getDb();
  const [coins, paid, carried] = await Promise.all([
    db
      .select({ creator: schema.tokens.creator, coins: sql<number>`count(*)::int`, vol: sql<number>`coalesce(sum(${schema.tokens.volume24hUsd}), 0)` })
      .from(schema.tokens)
      .where(eq(schema.tokens.kind, "curve"))
      .groupBy(schema.tokens.creator),
    db
      .select({
        creator: schema.creatorPayouts.creator,
        solLamports: sql<string>`coalesce(sum(${schema.creatorPayouts.amount}) filter (where coalesce(${schema.tokens.quoteMint}, ${SOL_MINT}) = ${SOL_MINT}), 0)::text`,
        usd: sql<number>`coalesce(sum(${schema.creatorPayouts.amountUsd}), 0)`,
        last: sql<Date>`max(${schema.creatorPayouts.createdAt})`,
      })
      .from(schema.creatorPayouts)
      .leftJoin(schema.tokens, eq(schema.tokens.mint, schema.creatorPayouts.mint))
      .groupBy(schema.creatorPayouts.creator),
    db.select().from(schema.creatorBalances),
  ]);
  const paidBy = new Map(paid.map((p) => [p.creator, { sol: Number(p.solLamports) / LAMPORTS_PER_SOL, usd: Number(p.usd), last: new Date(p.last).getTime() }]));
  const carriedBy = new Map(carried.map((c) => [c.creator, Number(c.accrued) / LAMPORTS_PER_SOL]));
  return coins
    .map((c) => ({
      creator: c.creator,
      coins: c.coins,
      paidSol: paidBy.get(c.creator)?.sol ?? 0,
      paidUsd: paidBy.get(c.creator)?.usd ?? 0,
      lastPaidAt: paidBy.get(c.creator)?.last ?? null,
      carriedSol: carriedBy.get(c.creator) ?? 0,
      volume24hUsd: Number(c.vol),
    }))
    .sort((a, b) => b.paidUsd - a.paidUsd || b.paidSol + b.carriedSol - (a.paidSol + a.carriedSol) || b.volume24hUsd - a.volume24hUsd);
}

// ── Launch funnel ─────────────────────────────────────────────────────────

export type LaunchStatus = "awaiting_payment" | "paid" | "creating" | "done" | "failed" | "refunded";

export interface FunnelWindow {
  started: number;
  paid: number;
  done: number;
  failed: number;
  refunded: number;
  /** Still in flight (paid or creating) — should be near zero. */
  inFlight: number;
  /** Abandoned before paying. */
  abandoned: number;
}

export interface FailedLaunch {
  id: string;
  creator: string;
  name: string;
  symbol: string;
  status: string;
  error: string | null;
  paymentSig: string | null;
  refundSig: string | null;
  costSol: number;
  at: number;
}

export interface LaunchFunnel {
  today: FunnelWindow;
  week: FunnelWindow;
  all: FunnelWindow;
  failed: FailedLaunch[];
}

/** Where launches get stuck: counts per status for today / 7 days / all time, plus the failures. */
export async function launchFunnel(): Promise<LaunchFunnel> {
  const db = getDb();
  const windowFor = async (since: Date | null): Promise<FunnelWindow> => {
    const rows = await db
      .select({ status: schema.launches.status, count: sql<number>`count(*)::int` })
      .from(schema.launches)
      .where(since ? gte(schema.launches.createdAt, since) : undefined)
      .groupBy(schema.launches.status);
    const n = (s: LaunchStatus) => rows.find((r) => r.status === s)?.count ?? 0;
    const started = rows.reduce((s, r) => s + r.count, 0);
    const done = n("done");
    const failed = n("failed");
    const refunded = n("refunded");
    const inFlight = n("paid") + n("creating");
    const abandoned = n("awaiting_payment");
    return { started, paid: started - abandoned, done, failed, refunded, inFlight, abandoned };
  };
  const [today, week, all, failed] = await Promise.all([
    windowFor(new Date(Date.now() - DAY_MS)),
    windowFor(new Date(Date.now() - 7 * DAY_MS)),
    windowFor(null),
    db
      .select()
      .from(schema.launches)
      .where(sql`${schema.launches.status} in ('failed', 'refunded', 'paid', 'creating')`)
      .orderBy(desc(schema.launches.createdAt))
      .limit(20),
  ]);
  return {
    today,
    week,
    all,
    failed: failed.map((l) => ({
      id: l.id,
      creator: l.creator,
      name: l.name,
      symbol: l.symbol,
      status: l.status,
      error: l.error,
      paymentSig: l.paymentSig,
      refundSig: l.refundSig,
      costSol: Number(l.costLamports) / LAMPORTS_PER_SOL,
      at: l.createdAt.getTime(),
    })),
  };
}
