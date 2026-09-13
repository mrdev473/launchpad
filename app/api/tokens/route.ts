import { NextRequest, NextResponse } from "next/server";
import { PublicKey } from "@solana/web3.js";
import { LaunchLabProvider } from "@/lib/curve/launchlab";
import { marketCapQuote, progressBps, spotPrice, uiAmount } from "@/lib/curve/math";
import { LAUNCHLAB_PLATFORM_ID } from "@/lib/curve/params";
import { getDb, schema } from "@/lib/db/client";
import { serverConnection } from "@/lib/server-rpc";

/** An https? URL of sane length, or undefined — never a validation error. */
function optionalUrl(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return /^https?:\/\//.test(trimmed) && trimmed.length <= 200 ? trimmed : undefined;
}

/**
 * Register a bonding-curve launch. Nothing in the body is trusted: the pool
 * is read on-chain and must exist, belong to OUR platform, be for the
 * claimed mint and have the claimed creator.
 */
export async function POST(req: NextRequest) {
  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const { mint, poolId, creator, name, symbol, image, network } = body;
  if (
    typeof mint !== "string" ||
    typeof poolId !== "string" ||
    typeof creator !== "string" ||
    typeof name !== "string" ||
    typeof symbol !== "string" ||
    typeof image !== "string" ||
    (network !== "devnet" && network !== "mainnet-beta") ||
    !name.trim() ||
    name.length > 32 ||
    symbol.length > 10
  ) {
    return NextResponse.json({ error: "Invalid payload" }, { status: 400 });
  }
  let poolKey: PublicKey;
  try {
    poolKey = new PublicKey(poolId);
    new PublicKey(mint);
    new PublicKey(creator);
  } catch {
    return NextResponse.json({ error: "Invalid address" }, { status: 400 });
  }
  if (!LAUNCHLAB_PLATFORM_ID) {
    return NextResponse.json({ error: "Launchpad not configured" }, { status: 503 });
  }

  const provider = new LaunchLabProvider(network);
  let snap;
  try {
    snap = await provider.readPool(serverConnection(network), poolKey);
  } catch {
    return NextResponse.json({ error: "Could not verify pool" }, { status: 502 });
  }
  if (!snap) return NextResponse.json({ error: "Pool not found on-chain" }, { status: 422 });
  if (snap.mint !== mint || snap.creator !== creator || snap.platformId !== LAUNCHLAB_PLATFORM_ID) {
    return NextResponse.json({ error: "Pool does not match" }, { status: 422 });
  }

  const description =
    typeof body.description === "string" && body.description.trim()
      ? body.description.trim().slice(0, 500)
      : null;
  const createdSig = typeof body.signature === "string" ? body.signature.slice(0, 120) : null;

  await getDb()
    .insert(schema.tokens)
    .values({
      mint,
      kind: "curve",
      provider: "launchlab",
      network,
      creator,
      name: name.trim(),
      symbol: symbol.trim().toUpperCase(),
      image,
      description,
      supply: uiAmount(snap.state.supply, snap.state.decimalsA).toString(),
      decimals: snap.state.decimalsA,
      website: optionalUrl(body.website) ?? null,
      twitter: optionalUrl(body.twitter) ?? null,
      telegram: optionalUrl(body.telegram) ?? null,
      createdAt: new Date(),
      poolId,
      quoteMint: snap.quoteMint,
      status: snap.state.status === 0 ? "live" : snap.state.status === 1 ? "migrating" : "graduated",
      createdSig,
      virtualA: snap.state.virtualA.toString(),
      virtualB: snap.state.virtualB.toString(),
      realA: snap.state.realA.toString(),
      realB: snap.state.realB.toString(),
      priceQuote: spotPrice(snap.state),
      raisedQuote: uiAmount(snap.state.realB, snap.state.decimalsB),
      progressBps: progressBps(snap.state),
      marketCapUsd: null,
      volume24hUsd: 0,
      trades24h: 0,
    })
    .onConflictDoNothing({ target: schema.tokens.mint });

  return NextResponse.json({
    ok: true,
    marketCapQuote: marketCapQuote(snap.state),
  });
}
