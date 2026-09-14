import { NextRequest, NextResponse } from "next/server";
import { isAuthorizedJob } from "@/lib/jobs/auth";
import { refreshEvmMarket } from "@/lib/jobs/evm-market";

export const runtime = "nodejs";
export const maxDuration = 60;

/** Cron: every 2 minutes. DexScreener market data for Robinhood coins. */
export async function GET(req: NextRequest) {
  if (!isAuthorizedJob(req)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (process.env.JOBS_PAUSED === "1") return NextResponse.json({ ok: false, paused: true });
  try {
    return NextResponse.json({ ok: true, ...(await refreshEvmMarket()) });
  } catch (e) {
    console.error("evm-market failed", e);
    return NextResponse.json({ ok: false, error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
