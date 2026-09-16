import { NextRequest, NextResponse } from "next/server";
import { desc, eq } from "drizzle-orm";
import { isAdmin } from "@/lib/admin-auth";
import { getDb, schema } from "@/lib/db/client";
import { adminCoins, adminCreators } from "@/lib/admin-data";
import { quoteInfo, toUi } from "@/lib/quotes/lookup";
import { iso, toCsv } from "@/lib/admin/csv";

export const runtime = "nodejs";

const LIMIT = 20_000;

/** Admin: download a table as CSV. kind = claims | payouts | sweeps | coins | creators | launches */
export async function GET(_req: NextRequest, { params }: { params: Promise<{ kind: string }> }) {
  if (!(await isAdmin())) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const { kind } = await params;
  const db = getDb();
  let csv: string;

  switch (kind) {
    case "claims": {
      const rows = await db.select().from(schema.feeClaims).orderBy(desc(schema.feeClaims.claimedAt)).limit(LIMIT);
      csv = toCsv(
        ["claimed_at", "source", "currency", "amount", "amount_usd", "wallet", "quote_mint", "signature"],
        rows.map((r) => {
          const q = quoteInfo(r.quoteMint);
          return [iso(r.claimedAt), r.source, q.symbol, toUi(r.amount, q.decimals), r.amountUsd, r.wallet, r.quoteMint, r.signature];
        })
      );
      break;
    }
    case "payouts": {
      const cp = schema.creatorPayouts;
      const t = schema.tokens;
      const rows = await db
        .select({ p: cp, quoteMint: t.quoteMint, quoteDecimals: t.quoteDecimals, coinSymbol: t.symbol })
        .from(cp)
        .leftJoin(t, eq(t.mint, cp.mint))
        .orderBy(desc(cp.createdAt))
        .limit(LIMIT);
      csv = toCsv(
        ["paid_at", "creator", "coin", "mint", "currency", "amount", "amount_usd", "period_start", "period_end", "signature"],
        rows.map(({ p, quoteMint, quoteDecimals, coinSymbol }) => {
          const q = quoteInfo(quoteMint);
          return [iso(p.createdAt), p.creator, coinSymbol, p.mint, q.symbol, toUi(p.amount, quoteDecimals ?? q.decimals), p.amountUsd, iso(p.periodStart), iso(p.periodEnd), p.signature];
        })
      );
      break;
    }
    case "sweeps": {
      const rows = await db.select().from(schema.treasuryTransfers).orderBy(desc(schema.treasuryTransfers.createdAt)).limit(LIMIT);
      csv = toCsv(
        ["swept_at", "purpose", "currency", "amount", "amount_usd", "from_wallet", "to_wallet", "signature"],
        rows.map((r) => {
          const q = quoteInfo(r.mint);
          return [iso(r.createdAt), r.purpose, q.symbol, toUi(r.amount, q.decimals), r.amountUsd, r.fromWallet, r.toWallet, r.signature];
        })
      );
      break;
    }
    case "coins": {
      const coins = await adminCoins();
      csv = toCsv(
        ["created_at", "name", "symbol", "mint", "creator", "pair", "status", "hidden", "market_cap_usd", "volume_24h_usd", "trades_24h", "holders", "curve_pct", "creator_paid", "our_fees_est"],
        coins.map((c) => [iso(c.createdAt), c.name, c.symbol, c.mint, c.creator, c.quoteSymbol, c.status, c.flagged ? "yes" : "no", c.marketCapUsd, c.volume24hUsd, c.trades24h, c.holders, c.progressBps == null ? null : c.progressBps / 100, c.creatorPaid, c.ourFeesEst])
      );
      break;
    }
    case "creators": {
      const creators = await adminCreators();
      csv = toCsv(
        ["creator", "coins", "volume_24h_usd", "paid_sol", "paid_usd_all_currencies", "waiting_sol", "last_paid_at"],
        creators.map((c) => [c.creator, c.coins, c.volume24hUsd, c.paidSol, c.paidUsd, c.carriedSol, iso(c.lastPaidAt)])
      );
      break;
    }
    case "launches": {
      const rows = await db.select().from(schema.launches).orderBy(desc(schema.launches.createdAt)).limit(LIMIT);
      csv = toCsv(
        ["started_at", "status", "name", "symbol", "creator", "pair", "cost_sol", "mint", "payment_sig", "create_sig", "refund_sig", "error"],
        rows.map((r) => [iso(r.createdAt), r.status, r.name, r.symbol, r.creator, quoteInfo(r.quoteMint).symbol, Number(r.costLamports) / 1e9, r.mint, r.paymentSig, r.createSig, r.refundSig, r.error])
      );
      break;
    }
    default:
      return NextResponse.json({ error: "unknown export" }, { status: 404 });
  }

  const stamp = new Date().toISOString().slice(0, 10);
  return new NextResponse(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="coinfast-${kind}-${stamp}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
