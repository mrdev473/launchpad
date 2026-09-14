import { NextRequest, NextResponse } from "next/server";
import { isAuthorizedJob } from "@/lib/jobs/auth";
import { indexEvm } from "@/lib/jobs/evm-index";

export const runtime = "nodejs";
export const maxDuration = 120;

/** Cron: every minute. Indexes Robinhood Chain launcher logs into the tokens table. */
export async function GET(req: NextRequest) {
  if (!isAuthorizedJob(req)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (process.env.JOBS_PAUSED === "1") return NextResponse.json({ ok: false, paused: true });
  try {
    return NextResponse.json({ ok: true, ...(await indexEvm()) });
  } catch (e) {
    console.error("evm-index failed", e);
    return NextResponse.json({ ok: false, error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
