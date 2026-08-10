import { NextRequest, NextResponse } from "next/server";
import { mkdir, readFile, writeFile } from "fs/promises";
import path from "path";
import { Connection, PublicKey } from "@solana/web3.js";
import {
  ASSOCIATED_TOKEN_PROGRAM_ID,
  TOKEN_2022_PROGRAM_ID,
  getAssociatedTokenAddressSync,
} from "@solana/spl-token";
import { rpcEndpoint, type Network } from "@/lib/network";

export const runtime = "nodejs";

export interface Launch {
  mint: string;
  creator: string;
  name: string;
  symbol: string;
  image: string;
  network: Network;
  createdAt: number;
}

const MAX_STORED = 1000;
const PER_CREATOR = 20;
const LOCAL_PATH = path.join(process.cwd(), ".uploads", "launches.json");
const BLOB_PATH = "launches/launches.json";

async function readLaunches(): Promise<Launch[]> {
  try {
    if (process.env.BLOB_READ_WRITE_TOKEN) {
      const { list } = await import("@vercel/blob");
      const { blobs } = await list({ prefix: BLOB_PATH, limit: 1 });
      if (!blobs.length) return [];
      const res = await fetch(blobs[0].url, { cache: "no-store" });
      return (await res.json()) as Launch[];
    }
    return JSON.parse(await readFile(LOCAL_PATH, "utf8")) as Launch[];
  } catch {
    return [];
  }
}

async function writeLaunches(launches: Launch[]): Promise<void> {
  const json = JSON.stringify(launches);
  if (process.env.BLOB_READ_WRITE_TOKEN) {
    const { put } = await import("@vercel/blob");
    await put(BLOB_PATH, json, {
      access: "public",
      contentType: "application/json",
      addRandomSuffix: false,
      allowOverwrite: true,
    });
    return;
  }
  await mkdir(path.dirname(LOCAL_PATH), { recursive: true });
  await writeFile(LOCAL_PATH, json);
}

/** Personal launch history: requires ?creator=<wallet>, optional &network=. */
export async function GET(req: NextRequest) {
  const creator = req.nextUrl.searchParams.get("creator");
  const network = req.nextUrl.searchParams.get("network");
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

export async function POST(req: NextRequest) {
  let body: Partial<Launch>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const { mint, creator, name, symbol, image, network } = body;
  if (
    typeof mint !== "string" ||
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
    const connection = new Connection(rpcEndpoint(network), "confirmed");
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

  const launches = await readLaunches();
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
  });
  await writeLaunches(launches.slice(0, MAX_STORED));
  return NextResponse.json({ ok: true });
}
