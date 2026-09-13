import { NextRequest, NextResponse } from "next/server";
import { isAuthorizedJob } from "@/lib/jobs/auth";
import { harvestLpFees } from "@/lib/jobs/harvest-lp";

export const runtime = "nodejs";
export const maxDuration = 300;

/** Cron: every 6 hours. Harvests locked-LP fees of graduated coins and splits them creator / treasury. */
export async function GET(req: NextRequest) {
  if (!isAuthorizedJob(req)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (process.env.JOBS_PAUSED === "1") return NextResponse.json({ ok: false, paused: true });
  try {
    const stats = await harvestLpFees();
    return NextResponse.json({ ok: stats.errors.length === 0, ...stats });
  } catch (e) {
    console.error("harvest-lp failed", e);
    return NextResponse.json({ ok: false, error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
