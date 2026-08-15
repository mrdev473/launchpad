/**
 * Self-hosted visitor stats for the /admin dashboard, one counter object in
 * Vercel Blob (local file in dev) — same zero-database pattern as the launch
 * registry. Counting is best-effort by design: the read-modify-write race can
 * drop a pageview under concurrent traffic, which is acceptable here.
 *
 * Privacy: no raw IP or user agent is ever stored. A visitor is a salted
 * SHA-256 hash whose pre-image includes the date, so identifiers rotate daily
 * and cannot be correlated across days.
 */

import { createHash } from "crypto";
import { mkdir, readFile, writeFile } from "fs/promises";
import path from "path";

export interface DayStats {
  pageviews: number;
  /** Daily-rotating salted visitor hashes (12 hex chars each). */
  visitors: string[];
  /** Unique visitors per ISO country code (from Vercel's geo header) —
   *  absent on days recorded before this field existed. */
  countries?: Record<string, number>;
}

/** Keyed by UTC day, "YYYY-MM-DD". */
export type StatsStore = Record<string, DayStats>;

/** Past this many uniques per day the visitors list stops growing (blob size
 *  guard); pageviews keep counting. */
export const MAX_VISITORS_PER_DAY = 2000;
export const RETENTION_DAYS = 90;

const LOCAL_PATH = path.join(process.cwd(), ".uploads", "stats.json");
const BLOB_PATH = "stats/stats.json";

export async function readStats(): Promise<StatsStore> {
  try {
    if (process.env.BLOB_READ_WRITE_TOKEN) {
      const { list } = await import("@vercel/blob");
      const { blobs } = await list({ prefix: BLOB_PATH, limit: 1 });
      if (!blobs.length) return {};
      const res = await fetch(blobs[0].url, { cache: "no-store" });
      return (await res.json()) as StatsStore;
    }
    return JSON.parse(await readFile(LOCAL_PATH, "utf8")) as StatsStore;
  } catch {
    return {};
  }
}

async function writeStats(store: StatsStore): Promise<void> {
  const json = JSON.stringify(store);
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

/** Same privacy contract as the stats store: salted, rotates daily. */
export function visitorHash(ip: string, ua: string): string {
  const day = new Date().toISOString().slice(0, 10);
  const salt = process.env.ADMIN_PASSWORD ?? "cb-salt";
  return createHash("sha256")
    .update(day + ip + ua + salt)
    .digest("hex")
    .slice(0, 12);
}

export async function recordPageview(
  ip: string,
  ua: string,
  country?: string | null
): Promise<void> {
  const day = new Date().toISOString().slice(0, 10);
  const visitor = visitorHash(ip, ua);

  const store = await readStats();
  const entry = (store[day] ??= { pageviews: 0, visitors: [] });
  entry.pageviews += 1;
  if (
    entry.visitors.length < MAX_VISITORS_PER_DAY &&
    !entry.visitors.includes(visitor)
  ) {
    entry.visitors.push(visitor);
    if (country && /^[A-Z]{2}$/.test(country)) {
      entry.countries ??= {};
      entry.countries[country] = (entry.countries[country] ?? 0) + 1;
    }
  }

  const cutoff = Date.now() - RETENTION_DAYS * 24 * 60 * 60 * 1000;
  for (const key of Object.keys(store)) {
    if (new Date(`${key}T00:00:00Z`).getTime() < cutoff) delete store[key];
  }

  await writeStats(store);
}
