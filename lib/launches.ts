import { mkdir, readFile, writeFile } from "fs/promises";
import path from "path";
import { PublicKey } from "@solana/web3.js";
import {
  TOKEN_2022_PROGRAM_ID,
  getMint,
  getTokenMetadata,
} from "@solana/spl-token";
import { type Network } from "@/lib/network";
import { serverConnection } from "@/lib/server-rpc";

export interface Launch {
  mint: string;
  creator: string;
  name: string;
  symbol: string;
  image: string;
  network: Network;
  createdAt: number;
  /** Details recorded since the coin-page feature shipped; older rows lack
   *  them and are backfilled on-chain by {@link enrichLaunch}. */
  description?: string;
  supply?: string;
  decimals?: number;
  website?: string;
  twitter?: string;
  telegram?: string;
}

export const MAX_STORED = 1000;
export const PER_CREATOR = 20;

const LOCAL_PATH = path.join(process.cwd(), ".uploads", "launches.json");
const BLOB_PATH = "launches/launches.json";

export async function readLaunches(): Promise<Launch[]> {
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

export async function writeLaunches(launches: Launch[]): Promise<void> {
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

export async function getLaunch(mint: string): Promise<Launch | null> {
  const launches = await readLaunches();
  return launches.find((l) => l.mint === mint) ?? null;
}

export async function getRecentLaunches(
  limit: number,
  network?: Network
): Promise<Launch[]> {
  const launches = await readLaunches();
  return launches
    .filter((l) => !network || l.network === network)
    .slice(0, limit);
}

/**
 * Backfill details missing from rows written before they were recorded, by
 * reading the mint's on-chain Token-2022 metadata (description and socials
 * live in additionalMetadata). Best-effort: returns the launch unchanged on
 * any RPC failure.
 */
export async function enrichLaunch(launch: Launch): Promise<Launch> {
  if (launch.description !== undefined && launch.supply !== undefined) {
    return launch;
  }
  try {
    const connection = serverConnection(launch.network);
    const mintKey = new PublicKey(launch.mint);
    const [mintInfo, meta] = await Promise.all([
      getMint(connection, mintKey, "confirmed", TOKEN_2022_PROGRAM_ID),
      getTokenMetadata(connection, mintKey, "confirmed", TOKEN_2022_PROGRAM_ID),
    ]);
    const extra = new Map(meta?.additionalMetadata ?? []);
    return {
      ...launch,
      description: launch.description ?? extra.get("description") ?? "",
      supply:
        launch.supply ??
        (mintInfo.supply / 10n ** BigInt(mintInfo.decimals)).toString(),
      decimals: launch.decimals ?? mintInfo.decimals,
      website: launch.website ?? extra.get("website"),
      twitter: launch.twitter ?? extra.get("twitter"),
      telegram: launch.telegram ?? extra.get("telegram"),
    };
  } catch {
    return launch;
  }
}
