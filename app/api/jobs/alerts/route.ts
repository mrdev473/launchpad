import { NextRequest, NextResponse } from "next/server";
import { isAuthorizedJob } from "@/lib/jobs/auth";
import { runAlertCheck } from "@/lib/alerts/check";

export const runtime = "nodejs";
export const maxDuration = 60;

/** Cron: every 15 minutes. Checks jobs, wallets, launches and reports; messages Telegram on change. */
export async function GET(req: NextRequest) {
  if (!isAuthorizedJob(req)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (process.env.JOBS_PAUSED === "1") return NextResponse.json({ ok: false, paused: true });
  try {
    const stats = await runAlertCheck();
    return NextResponse.json({ ok: true, ...stats });
  } catch (e) {
    console.error("alerts failed", e);
    return NextResponse.json({ ok: false, error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
