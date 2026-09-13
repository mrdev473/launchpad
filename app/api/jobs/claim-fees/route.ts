import { NextRequest, NextResponse } from "next/server";
import { isAuthorizedJob } from "@/lib/jobs/auth";
import { claimAndSweep } from "@/lib/jobs/claim-fees";

export const runtime = "nodejs";
export const maxDuration = 120;

/** Cron: every 15 minutes. Claims the platform fee vault and sweeps to the treasury. */
export async function GET(req: NextRequest) {
  if (!isAuthorizedJob(req)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (process.env.JOBS_PAUSED === "1") return NextResponse.json({ ok: false, paused: true });
  try {
    const stats = await claimAndSweep();
    return NextResponse.json({ ok: true, ...stats });
  } catch (e) {
    console.error("claim-fees failed", e);
    return NextResponse.json({ ok: false, error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
