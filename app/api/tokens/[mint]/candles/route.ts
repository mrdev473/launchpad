import { NextRequest, NextResponse } from "next/server";
import { getLaunch } from "@/lib/launches";
import { candlesFromTrades, getCandles, mergeLiveCandles, TIMEFRAME_SECONDS, TIMEFRAMES, type Timeframe } from "@/lib/token-data";
import { getLiveTrades } from "@/lib/trades/live";

export const runtime = "nodejs";

/** Candles: Raydium's history for the past, live trades from the chain for the last buckets; 1s is live-only. */
export async function GET(req: NextRequest, ctx: { params: Promise<{ mint: string }> }) {
  const { mint } = await ctx.params;
  const tf = (req.nextUrl.searchParams.get("tf") ?? "1m") as Timeframe;
  if (!TIMEFRAMES.includes(tf)) return NextResponse.json({ error: "Bad timeframe" }, { status: 400 });
  const launch = await getLaunch(mint);
  if (!launch || launch.kind !== "curve" || !launch.poolId) {
    return NextResponse.json({ error: "Not a curve token" }, { status: 404 });
  }
  const live = await getLiveTrades(launch, 50).catch(() => []);
  const liveCandles = candlesFromTrades(live, TIMEFRAME_SECONDS[tf]);
  const candles = tf === "1s" ? liveCandles : mergeLiveCandles(await getCandles(launch.poolId, tf).catch(() => []), liveCandles);
  return NextResponse.json({ candles }, { headers: { "Cache-Control": "public, s-maxage=2, stale-while-revalidate=5" } });
}
