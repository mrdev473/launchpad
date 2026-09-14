import { NextRequest, NextResponse } from "next/server";
import { getLaunch } from "@/lib/launches";
import { get24hVolumeSol, getTokenState } from "@/lib/token-data";

export const runtime = "nodejs";

/** Live curve state for a token page (polled). */
export async function GET(_req: NextRequest, ctx: { params: Promise<{ mint: string }> }) {
  const { mint } = await ctx.params;
  const launch = await getLaunch(mint);
  if (!launch || launch.kind !== "curve" || !launch.poolId) {
    return NextResponse.json({ error: "Not a curve token" }, { status: 404 });
  }
  const [state, vol] = await Promise.all([
    getTokenState(launch.network, launch.poolId),
    get24hVolumeSol(launch.poolId).catch(() => ({ volumeSol: 0, trades: 0 })),
  ]);
  if (!state) return NextResponse.json({ error: "Pool not found" }, { status: 404 });
  return NextResponse.json(
    { ...state, volume24hSol: vol.volumeSol, volume24hUsd: vol.volumeSol * state.quoteUsd, trades24h: vol.trades },
    { headers: { "Cache-Control": "public, s-maxage=5, stale-while-revalidate=15" } }
  );
}
