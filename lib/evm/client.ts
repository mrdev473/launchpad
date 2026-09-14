/** Server-side viem client for Robinhood Chain: primary RPC with fallbacks, batching, retries. */

import { createPublicClient, fallback, http } from "viem";
import { robinhood } from "./chain";

const RPC_TIMEOUT_MS = 10_000;

let client: ReturnType<typeof make> | null = null;

function make() {
  const urls = [robinhood.rpc.server, ...robinhood.rpc.fallbacks.filter((u) => u !== robinhood.rpc.server)];
  return createPublicClient({
    chain: robinhood.chain,
    transport: fallback(
      urls.map((url) => http(url, { timeout: RPC_TIMEOUT_MS, retryCount: 3, retryDelay: 400, batch: { batchSize: 100, wait: 16 } })),
      { rank: false, retryCount: 1 }
    ),
    batch: { multicall: true },
  });
}

export function evmClient() {
  if (!client) client = make();
  return client;
}

/** Memoised block-timestamp resolver for one indexing pass. */
export function blockTimestampResolver(): (blockNumber: bigint) => Promise<Date> {
  const memo = new Map<bigint, Promise<Date>>();
  return (blockNumber) => {
    let p = memo.get(blockNumber);
    if (!p) {
      p = evmClient()
        .getBlock({ blockNumber, includeTransactions: false })
        .then((b) => new Date(Number(b.timestamp) * 1000));
      memo.set(blockNumber, p);
    }
    return p;
  };
}
