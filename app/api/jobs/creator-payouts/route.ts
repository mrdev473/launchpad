import { NextRequest, NextResponse } from "next/server";
import { isAuthorizedJob } from "@/lib/jobs/auth";
import { payCreators } from "@/lib/jobs/creator-payouts";

export const runtime = "nodejs";
export const maxDuration = 300;

/** Cron: every 6 hours. Claims the launcher's creator-fee vault and pays creators. */
export async function GET(req: NextRequest) {
  if (!isAuthorizedJob(req)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (process.env.JOBS_PAUSED === "1") return NextResponse.json({ ok: false, paused: true });
  try {
    const stats = await payCreators();
    return NextResponse.json({ ok: true, ...stats });
  } catch (e) {
    console.error("creator-payouts failed", e);
    return NextResponse.json({ ok: false, error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
