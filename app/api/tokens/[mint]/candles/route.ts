import { NextRequest, NextResponse } from "next/server";
import { getLaunch } from "@/lib/launches";
import { getCandles, TIMEFRAMES, type Timeframe } from "@/lib/token-data";

export const runtime = "nodejs";

export async function GET(req: NextRequest, ctx: { params: Promise<{ mint: string }> }) {
  const { mint } = await ctx.params;
  const tf = (req.nextUrl.searchParams.get("tf") ?? "1m") as Timeframe;
  if (!TIMEFRAMES.includes(tf)) return NextResponse.json({ error: "Bad timeframe" }, { status: 400 });
  const launch = await getLaunch(mint);
  if (!launch || launch.kind !== "curve" || !launch.poolId) {
    return NextResponse.json({ error: "Not a curve token" }, { status: 404 });
  }
  const candles = await getCandles(launch.poolId, tf);
  return NextResponse.json(
    { candles },
    { headers: { "Cache-Control": "public, s-maxage=15, stale-while-revalidate=30" } }
  );
}
