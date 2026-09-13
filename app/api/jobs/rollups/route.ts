import { NextRequest, NextResponse } from "next/server";
import { isAuthorizedJob } from "@/lib/jobs/auth";
import { rollupCurveTokens } from "@/lib/jobs/rollups";

export const runtime = "nodejs";
export const maxDuration = 120;

/** Cron: every minute. Holder counts every 5th minute (RPC-heavier). */
export async function GET(req: NextRequest) {
  if (!isAuthorizedJob(req)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const withHolders = new Date().getMinutes() % 5 === 0 || req.nextUrl.searchParams.get("holders") === "1";
  try {
    const stats = await rollupCurveTokens({ withHolders });
    return NextResponse.json({ ok: true, ...stats });
  } catch (e) {
    console.error("rollup job failed", e);
    return NextResponse.json({ ok: false, error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
