/**
 * Live-visitor presence for the /admin dashboard — one small object in Vercel
 * Blob (local file in dev), same best-effort pattern as the stats store.
 * Browsers heartbeat every 30s via /api/track; a visitor counts as "live"
 * while their last beat is inside LIVE_WINDOW_MS. Only the daily-rotating
 * salted visitor hash and a timestamp are stored.
 */

import { mkdir, readFile, writeFile } from "fs/promises";
import path from "path";

/** Last heartbeat per visitor hash, epoch ms. */
type PresenceStore = Record<string, number>;

/** Three missed 30s heartbeats before a visitor drops off. */
export const LIVE_WINDOW_MS = 90_000;
/** Entries older than this are pruned on write to keep the blob tiny. */
const PRUNE_MS = 10 * 60_000;

const LOCAL_PATH = path.join(process.cwd(), ".uploads", "presence.json");
const BLOB_PATH = "stats/presence.json";

async function readPresence(): Promise<PresenceStore> {
  try {
    if (process.env.BLOB_READ_WRITE_TOKEN) {
      const { list } = await import("@vercel/blob");
      const { blobs } = await list({ prefix: BLOB_PATH, limit: 1 });
      if (!blobs.length) return {};
      const res = await fetch(blobs[0].url, { cache: "no-store" });
      return (await res.json()) as PresenceStore;
    }
    return JSON.parse(await readFile(LOCAL_PATH, "utf8")) as PresenceStore;
  } catch {
    return {};
  }
}

async function writePresence(store: PresenceStore): Promise<void> {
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

export async function recordPresence(visitor: string): Promise<void> {
  const store = await readPresence();
  const now = Date.now();
  for (const [key, seen] of Object.entries(store)) {
    if (now - seen > PRUNE_MS) delete store[key];
  }
  store[visitor] = now;
  await writePresence(store);
}

export async function getLiveCount(): Promise<number> {
  const store = await readPresence();
  const cutoff = Date.now() - LIVE_WINDOW_MS;
  return Object.values(store).filter((seen) => seen >= cutoff).length;
}
