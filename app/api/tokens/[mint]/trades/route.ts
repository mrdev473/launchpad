import { NextRequest, NextResponse } from "next/server";
import { getLaunch } from "@/lib/launches";
import { getTrades } from "@/lib/token-data";
import { getLiveTrades } from "@/lib/trades/live";

export const runtime = "nodejs";

/** Recent trades: straight from the chain (seconds), backfilled from Raydium's history. */
export async function GET(_req: NextRequest, ctx: { params: Promise<{ mint: string }> }) {
  const { mint } = await ctx.params;
  const launch = await getLaunch(mint);
  if (!launch || launch.kind !== "curve" || !launch.poolId) {
    return NextResponse.json({ error: "Not a curve token" }, { status: 404 });
  }
  const [live, history] = await Promise.all([getLiveTrades(launch).catch(() => []), getTrades(launch.poolId, 50).catch(() => [])]);
  const seen = new Set(live.map((t) => t.txid));
  const trades = [...live, ...history.filter((t) => !seen.has(t.txid))].sort((a, b) => b.blockTime - a.blockTime).slice(0, 50);
  return NextResponse.json({ trades }, { headers: { "Cache-Control": "public, s-maxage=2, stale-while-revalidate=5" } });
}
