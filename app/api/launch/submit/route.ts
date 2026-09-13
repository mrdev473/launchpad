import { NextRequest, NextResponse } from "next/server";
import { submitLaunch } from "@/lib/launch/server";

export const runtime = "nodejs";
// Payment lookup + pool creation + confirmation + hand-over: allow 2 minutes.
export const maxDuration = 120;

/** Step 2 of a curve launch: verifies the payment and creates the coin. */
export async function POST(req: NextRequest) {
  let id = "";
  let signature = "";
  try {
    const body = await req.json();
    id = typeof body.id === "string" ? body.id : "";
    signature = typeof body.signature === "string" ? body.signature.trim() : "";
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  if (!/^[0-9a-f-]{36}$/.test(id) || !signature || signature.length > 120) {
    return NextResponse.json({ error: "Invalid payload" }, { status: 400 });
  }
  try {
    const r = await submitLaunch(id, signature);
    if (!r.ok) return NextResponse.json({ error: r.error, refundSig: r.refundSig }, { status: r.status });
    return NextResponse.json(r);
  } catch (e) {
    console.error("launch submit crashed", id, e);
    return NextResponse.json({ error: "Launch failed unexpectedly — if you paid, it will be refunded" }, { status: 500 });
  }
}
