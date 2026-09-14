/**
 * Robinhood Chain indexer (every minute): reads MemeLauncher logs from the
 * stored cursor up to a few blocks behind the head and upserts coins + fees.
 * Cursor lives in job_state (`evm:4663:lastBlock` / `lastHash`).
 */

import { randomUUID } from "crypto";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@/lib/db/client";
import { launcherAddresses, robinhood } from "@/lib/evm/chain";
import { blockTimestampResolver, evmClient } from "@/lib/evm/client";
import { launcherEvents } from "@/lib/evm/decode";
import { fetchEthPriceUsd, upsertFromLogs } from "@/lib/evm/index";

const CHUNK = 2000n;
const LAG = 30n;
const REWIND = 50n;
const MAX_CHUNKS = 40;
const KEY_BLOCK = `evm:${robinhood.chainId}:lastBlock`;
const KEY_HASH = `evm:${robinhood.chainId}:lastHash`;

export interface EvmIndexStats {
  from: string | null;
  to: string | null;
  head: string;
  logs: number;
  tokens: string[];
  fees: number;
  reorg: boolean;
  chunks: number;
  ms: number;
}

async function getState(key: string): Promise<string | null> {
  const [row] = await getDb().select().from(schema.jobState).where(eq(schema.jobState.key, key)).limit(1);
  return row?.value ?? null;
}
async function setState(key: string, value: string) {
  await getDb().insert(schema.jobState).values({ key, value }).onConflictDoUpdate({ target: schema.jobState.key, set: { value, updatedAt: new Date() } });
}

export async function indexEvm(): Promise<EvmIndexStats> {
  const started = Date.now();
  const db = getDb();
  const runId = randomUUID();
  await db.insert(schema.jobRuns).values({ id: runId, job: "evm-index" });
  const stats: EvmIndexStats = { from: null, to: null, head: "0", logs: 0, tokens: [], fees: 0, reorg: false, chunks: 0, ms: 0 };
  try {
    const launcher = robinhood.launcher;
    if (!launcher) throw new Error("Robinhood launcher not configured");
    const client = evmClient();
    const head = await client.getBlockNumber({ cacheTime: 0 });
    stats.head = head.toString();
    const safe = head > LAG ? head - LAG : 0n;
    const last = BigInt((await getState(KEY_BLOCK)) ?? "0");
    const lastHash = await getState(KEY_HASH);
    let start = last > 0n ? last + 1n : launcher.deployBlock;
    if (last > 0n && lastHash) {
      const b = await client.getBlock({ blockNumber: last, includeTransactions: false });
      if (b.hash.toLowerCase() !== lastHash.toLowerCase()) {
        stats.reorg = true;
        start = last > REWIND ? last - REWIND : launcher.deployBlock;
      }
    }
    if (start <= safe) {
      stats.from = start.toString();
      const blockTime = blockTimestampResolver();
      const ethUsd = await fetchEthPriceUsd().catch(() => undefined);
      const addresses = launcherAddresses();
      let from = start;
      while (from <= safe && stats.chunks < MAX_CHUNKS) {
        const to = from + CHUNK - 1n < safe ? from + CHUNK - 1n : safe;
        const raw = await client.getLogs({ address: addresses, events: launcherEvents, fromBlock: from, toBlock: to, strict: true });
        if (raw.length) {
          const r = await upsertFromLogs(raw, blockTime, {}, ethUsd);
          stats.logs += raw.length;
          stats.tokens.push(...r.tokens);
          stats.fees += r.fees;
        }
        const tip = await client.getBlock({ blockNumber: to, includeTransactions: false });
        await setState(KEY_BLOCK, to.toString());
        await setState(KEY_HASH, tip.hash);
        stats.to = to.toString();
        stats.chunks++;
        from = to + 1n;
      }
    }
    stats.ms = Date.now() - started;
    await db.update(schema.jobRuns).set({ finishedAt: new Date(), ok: true, stats: JSON.stringify(stats) }).where(eq(schema.jobRuns.id, runId));
    return stats;
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    await db.update(schema.jobRuns).set({ finishedAt: new Date(), ok: false, error: message.slice(0, 500) }).where(eq(schema.jobRuns.id, runId));
    throw e;
  }
}
