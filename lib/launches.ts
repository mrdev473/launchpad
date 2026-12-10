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

/**
 * Reads pick the newest of the legacy fixed-name file and any versioned
 * files (launches/v-*.json), so a future switch to one-blob-per-write needs
 * no read-side change.
 */
const VERSION_PREFIX = "launches/v-";

async function listVersions() {
  const { list } = await import("@vercel/blob");
  const { blobs } = await list({ prefix: "launches/", limit: 1000 });
  return blobs
    .filter(
      (b) => b.pathname === BLOB_PATH || b.pathname.startsWith(VERSION_PREFIX)
    )
    .sort((x, y) => +new Date(y.uploadedAt) - +new Date(x.uploadedAt));
}

/**
 * Strict read: throws when storage can't be read, so a write never replaces
 * the history with an empty list after a transient failure.
 */
export async function readLaunchesStrict(): Promise<Launch[]> {
  if (process.env.BLOB_READ_WRITE_TOKEN) {
    const versions = await listVersions();
    if (!versions.length) return [];
    const res = await fetch(versions[0].url, { cache: "no-store" });
    if (!res.ok) throw new Error(`launches read failed: ${res.status}`);
    const data: unknown = await res.json();
    if (!Array.isArray(data)) throw new Error("launches read: not an array");
    return data as Launch[];
  }
  try {
    return JSON.parse(await readFile(LOCAL_PATH, "utf8")) as Launch[];
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw err;
  }
}

/** Display read: never throws (pages show an empty list instead). */
export async function readLaunches(): Promise<Launch[]> {
  try {
    return await readLaunchesStrict();
  } catch (err) {
    console.error("readLaunches failed:", err);
    return [];
  }
}

export async function writeLaunches(launches: Launch[]): Promise<void> {
  const json = JSON.stringify(launches);
  if (process.env.BLOB_READ_WRITE_TOKEN) {
    // TODO(versioned writes): switch to a new blob per write (VERSION_PREFIX)
    // once a test write is approved — overwrites can be CDN-stale for ~60s.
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
    const safeHttp = (v: string | undefined) =>
      v && /^https?:\/\//i.test(v.trim()) ? v.trim() : undefined;
    return {
      ...launch,
      description: launch.description ?? extra.get("description") ?? "",
      supply:
        launch.supply ??
        (mintInfo.supply / 10n ** BigInt(mintInfo.decimals)).toString(),
      decimals: launch.decimals ?? mintInfo.decimals,
      website: launch.website ?? safeHttp(extra.get("website")),
      twitter: launch.twitter ?? safeHttp(extra.get("twitter")),
      telegram: launch.telegram ?? safeHttp(extra.get("telegram")),
    };
  } catch {
    return launch;
  }
}
