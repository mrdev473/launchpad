import { NextRequest, NextResponse } from "next/server";
import { getLaunch } from "@/lib/launches";
import { getTrades } from "@/lib/token-data";

export const runtime = "nodejs";

export async function GET(_req: NextRequest, ctx: { params: Promise<{ mint: string }> }) {
  const { mint } = await ctx.params;
  const launch = await getLaunch(mint);
  if (!launch || launch.kind !== "curve" || !launch.poolId) {
    return NextResponse.json({ error: "Not a curve token" }, { status: 404 });
  }
  const trades = await getTrades(launch.poolId, 50);
  return NextResponse.json(
    { trades },
    { headers: { "Cache-Control": "public, s-maxage=10, stale-while-revalidate=20" } }
  );
}
