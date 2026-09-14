import { NextRequest, NextResponse } from "next/server";
import { PublicKey } from "@solana/web3.js";
import { LAUNCH_RENT_LAMPORTS, prepareLaunch } from "@/lib/launch/server";

export const runtime = "nodejs";
export const maxDuration = 30;

function optionalUrl(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const t = value.trim();
  return /^https?:\/\//.test(t) && t.length <= 200 ? t : undefined;
}

/** Step 1 of a curve launch: returns the single-signer payment transaction. */
export async function POST(req: NextRequest) {
  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const { creator, name, symbol, uri, image } = body;
  if (
    typeof creator !== "string" || typeof name !== "string" || typeof symbol !== "string" ||
    typeof uri !== "string" || typeof image !== "string" ||
    !name.trim() || name.length > 32 || !/^[A-Za-z0-9]{1,10}$/.test(symbol) ||
    !/^https?:\/\//.test(uri) || !/^https?:\/\//.test(image)
  ) {
    return NextResponse.json({ error: "Invalid payload" }, { status: 400 });
  }
  try {
    new PublicKey(creator);
  } catch {
    return NextResponse.json({ error: "Invalid wallet" }, { status: 400 });
  }
  const firstBuyLamports = BigInt(Math.max(0, Math.round(Number(body.firstBuyLamports ?? 0))));
  try {
    const r = await prepareLaunch({
      creator,
      name: name.trim(),
      symbol: symbol.toUpperCase(),
      uri,
      image,
      description: typeof body.description === "string" ? body.description.trim().slice(0, 500) || undefined : undefined,
      website: optionalUrl(body.website),
      twitter: optionalUrl(body.twitter),
      telegram: optionalUrl(body.telegram),
      firstBuyLamports,
      quoteMint: typeof body.quoteMint === "string" && /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(body.quoteMint) ? body.quoteMint : undefined,
    });
    return NextResponse.json({
      id: r.id,
      costLamports: r.costLamports.toString(),
      rentLamports: LAUNCH_RENT_LAMPORTS.toString(),
      launcher: r.launcher,
      paymentTxBase64: r.paymentTxBase64,
    });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "prepare failed" }, { status: 400 });
  }
}
