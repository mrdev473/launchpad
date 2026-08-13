import { NextRequest, NextResponse } from "next/server";
import { claimDeposit, getCreditBalance } from "@/lib/credits";

export const maxDuration = 30;

/** Current AI-generation balance: ?wallet=<address>. */
export async function GET(req: NextRequest) {
  const wallet = req.nextUrl.searchParams.get("wallet");
  if (!wallet) {
    return NextResponse.json({ error: "Missing wallet" }, { status: 400 });
  }
  const credits = await getCreditBalance(wallet);
  return NextResponse.json(
    { credits },
    { headers: { "Cache-Control": "no-store" } }
  );
}

/** Claim a deposit: { wallet, signature } — verified on-chain. */
export async function POST(req: NextRequest) {
  let wallet: string;
  let signature: string;
  try {
    const body = await req.json();
    wallet = typeof body.wallet === "string" ? body.wallet.trim() : "";
    signature = typeof body.signature === "string" ? body.signature.trim() : "";
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  if (!wallet || !signature || signature.length > 120) {
    return NextResponse.json({ error: "Invalid payload" }, { status: 400 });
  }

  try {
    const result = await claimDeposit(wallet, signature);
    if (!result.ok) {
      return NextResponse.json(
        { error: result.error },
        { status: result.status }
      );
    }
    return NextResponse.json({ credits: result.credits });
  } catch (err) {
    // e.g. credit storage unavailable — the deposit signature stays
    // claimable, so an honest retry-later beats an opaque crash.
    console.error("credits claim failed", err);
    return NextResponse.json(
      { error: "Could not record the deposit — try again shortly" },
      { status: 500 }
    );
  }
}
