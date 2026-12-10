import { NextRequest, NextResponse } from "next/server";
import { PublicKey } from "@solana/web3.js";
import {
  ASSOCIATED_TOKEN_PROGRAM_ID,
  TOKEN_2022_PROGRAM_ID,
  getAssociatedTokenAddressSync,
} from "@solana/spl-token";
import { serverConnection } from "@/lib/server-rpc";
import {
  MAX_STORED,
  PER_CREATOR,
  readLaunches,
  readLaunchesStrict,
  writeLaunches,
  type Launch,
} from "@/lib/launches";

export type { Launch } from "@/lib/launches";

/**
 * Launch history. Two modes:
 *  - ?creator=<wallet>            personal history (uncached)
 *  - ?scope=all&limit=N&offset=M  site-wide feed, newest first (CDN-cached
 *                                 30s), with `total` for pagination
 * Both accept an optional &network= filter.
 */
export async function GET(req: NextRequest) {
  const params = req.nextUrl.searchParams;
  const network = params.get("network");

  if (params.get("scope") === "all") {
    const limit = Math.min(Math.max(Number(params.get("limit")) || 12, 1), 100);
    const offset = Math.min(
      Math.max(Math.trunc(Number(params.get("offset")) || 0), 0),
      MAX_STORED
    );
    const launches = (await readLaunches()).filter(
      (l) => !network || l.network === network
    );
    return NextResponse.json(
      {
        launches: launches.slice(offset, offset + limit),
        total: launches.length,
      },
      {
        headers: {
          "Cache-Control": "public, s-maxage=30, stale-while-revalidate=60",
        },
      }
    );
  }

  const creator = params.get("creator");
  if (!creator) {
    return NextResponse.json({ launches: [] });
  }
  const launches = await readLaunches();
  return NextResponse.json(
    {
      launches: launches
        .filter(
          (l) => l.creator === creator && (!network || l.network === network)
        )
        .slice(0, PER_CREATOR),
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}

/** An https? URL of sane length, or undefined — never a validation error. */
function optionalUrl(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return /^https?:\/\//.test(trimmed) && trimmed.length <= 200
    ? trimmed
    : undefined;
}

export async function POST(req: NextRequest) {
  let body: Partial<Launch>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const { mint, creator, name, symbol, image, network } = body;
  const imageOk =
    typeof image === "string" &&
    image.length <= 500 &&
    (/^https?:\/\//i.test(image) || image.startsWith("/uploads/"));
  if (
    typeof mint !== "string" ||
    typeof creator !== "string" ||
    typeof name !== "string" ||
    typeof symbol !== "string" ||
    !imageOk ||
    (network !== "devnet" && network !== "mainnet-beta") ||
    !name.trim() ||
    name.length > 32 ||
    symbol.length > 10
  ) {
    return NextResponse.json({ error: "Invalid payload" }, { status: 400 });
  }

  // Optional coin-page details. Invalid values are dropped rather than
  // rejected: recording a real launch must never fail on cosmetics.
  const description =
    typeof body.description === "string" && body.description.trim()
      ? body.description.trim().slice(0, 500)
      : undefined;
  const supply =
    typeof body.supply === "string" && /^\d{1,20}$/.test(body.supply)
      ? body.supply
      : undefined;
  const decimals =
    typeof body.decimals === "number" &&
    Number.isInteger(body.decimals) &&
    body.decimals >= 0 &&
    body.decimals <= 9
      ? body.decimals
      : undefined;

  let mintKey: PublicKey;
  let creatorKey: PublicKey;
  try {
    mintKey = new PublicKey(mint);
    creatorKey = new PublicKey(creator);
  } catch {
    return NextResponse.json({ error: "Invalid address" }, { status: 400 });
  }

  // Anti-spoofing: the mint must exist on-chain as a Token-2022 mint, and the
  // claimed creator must actually hold it (at launch they hold full supply).
  try {
    const connection = serverConnection(network);
    const info = await connection.getAccountInfo(mintKey);
    if (!info || !info.owner.equals(TOKEN_2022_PROGRAM_ID)) {
      return NextResponse.json(
        { error: "Mint not found on-chain" },
        { status: 422 }
      );
    }
    const ata = getAssociatedTokenAddressSync(
      mintKey,
      creatorKey,
      false,
      TOKEN_2022_PROGRAM_ID,
      ASSOCIATED_TOKEN_PROGRAM_ID
    );
    const balance = await connection
      .getTokenAccountBalance(ata, "confirmed")
      .catch(() => null);
    if (!balance || !(Number(balance.value.amount) > 0)) {
      return NextResponse.json(
        { error: "Creator does not hold this token" },
        { status: 422 }
      );
    }
  } catch {
    return NextResponse.json({ error: "Could not verify mint" }, { status: 502 });
  }

  let launches: Launch[];
  try {
    // Strict: if storage can't be read, refuse to write rather than replace
    // the whole history with a one-entry list.
    launches = await readLaunchesStrict();
  } catch (err) {
    console.error("launch record: read failed", err);
    return NextResponse.json(
      { error: "Storage temporarily unavailable" },
      { status: 503 }
    );
  }
  if (launches.some((l) => l.mint === mint)) {
    return NextResponse.json({ ok: true });
  }
  launches.unshift({
    mint,
    creator,
    name: name.trim(),
    symbol: symbol.trim().toUpperCase(),
    image,
    network,
    createdAt: Date.now(),
    description,
    supply,
    decimals,
    website: optionalUrl(body.website),
    twitter: optionalUrl(body.twitter),
    telegram: optionalUrl(body.telegram),
  });
  await writeLaunches(launches.slice(0, MAX_STORED));
  return NextResponse.json({ ok: true });
}
