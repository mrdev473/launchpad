import { NextRequest, NextResponse } from "next/server";
import { isAdmin } from "@/lib/admin-auth";
import {
  addReport,
  readReports,
  setReportStatus,
  type ReportCategory,
  type ReportStatus,
} from "@/lib/reports";

// Per-IP fixed window on submissions, same best-effort in-memory pattern as
// generate-coin (per-instance, resets on cold start).
const WINDOW_MS = 10 * 60 * 1000;
const WINDOW_LIMIT = 5;
const hits = new Map<string, number[]>();

function rateLimited(ip: string): boolean {
  const now = Date.now();
  if (hits.size > 1000) {
    for (const [key, stamps] of hits) {
      if (stamps.every((t) => now - t >= WINDOW_MS)) hits.delete(key);
    }
  }
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < WINDOW_MS);
  if (recent.length >= WINDOW_LIMIT) {
    hits.set(ip, recent);
    return true;
  }
  recent.push(now);
  hits.set(ip, recent);
  return false;
}

export async function POST(req: NextRequest) {
  const ip =
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  if (rateLimited(ip)) {
    return NextResponse.json(
      { error: "Slow down — try again in a few minutes" },
      { status: 429 }
    );
  }

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  // Honeypot: a hidden form field humans never fill. Bots that do get a
  // success response, and nothing is stored.
  if (typeof body.website === "string" && body.website.trim()) {
    return NextResponse.json({ ok: true });
  }

  const category = body.category === "question" ? "question" : "bug";
  const message = typeof body.message === "string" ? body.message.trim() : "";
  if (message.length < 3 || message.length > 2000) {
    return NextResponse.json(
      { error: "Describe the issue in 3-2000 characters" },
      { status: 400 }
    );
  }
  // Optional contact fields — invalid values are dropped, not rejected,
  // matching the launches POST convention.
  const email =
    typeof body.email === "string" && body.email.trim().length <= 200
      ? body.email.trim() || undefined
      : undefined;
  const wallet =
    typeof body.wallet === "string" && body.wallet.trim().length <= 64
      ? body.wallet.trim() || undefined
      : undefined;

  await addReport({ category: category as ReportCategory, message, email, wallet });
  return NextResponse.json({ ok: true });
}

export async function GET() {
  if (!(await isAdmin())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  return NextResponse.json({ reports: await readReports() });
}

export async function PATCH(req: NextRequest) {
  if (!(await isAdmin())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  let id: string;
  let status: string;
  try {
    const body = await req.json();
    id = typeof body.id === "string" ? body.id : "";
    status = typeof body.status === "string" ? body.status : "";
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  if (status !== "open" && status !== "resolved") {
    return NextResponse.json({ error: "Invalid status" }, { status: 400 });
  }
  const found = await setReportStatus(id, status as ReportStatus);
  if (!found) {
    return NextResponse.json({ error: "Report not found" }, { status: 404 });
  }
  return NextResponse.json({ ok: true });
}
