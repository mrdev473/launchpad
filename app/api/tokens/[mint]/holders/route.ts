import { NextRequest, NextResponse } from "next/server";
import { getLaunch } from "@/lib/launches";
import { getHolders, getTokenState } from "@/lib/token-data";

export const runtime = "nodejs";

export async function GET(_req: NextRequest, ctx: { params: Promise<{ mint: string }> }) {
  const { mint } = await ctx.params;
  const launch = await getLaunch(mint);
  if (!launch || launch.kind !== "curve" || !launch.poolId) {
    return NextResponse.json({ error: "Not a curve token" }, { status: 404 });
  }
  const state = await getTokenState(launch.network, launch.poolId);
  if (!state) return NextResponse.json({ error: "Pool not found" }, { status: 404 });
  const holders = await getHolders(launch.network, mint, state.vaultA, state.supply, launch.decimals ?? 6);
  return NextResponse.json(
    { holders, creator: launch.creator },
    { headers: { "Cache-Control": "public, s-maxage=60, stale-while-revalidate=120" } }
  );
}
