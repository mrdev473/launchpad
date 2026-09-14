/**
 * Robinhood Chain indexing: turns launcher logs into `tokens` rows and
 * creation-fee `fee_claims`. Used by the launch registration route (one
 * receipt) and the cron indexer (log ranges). Idempotent: rows are keyed by
 * the token address (`tokens.mint`) and the fee tx hash.
 */

import { randomUUID } from "crypto";
import { eq } from "drizzle-orm";
import type { Address, Log } from "viem";
import { getDb, schema } from "@/lib/db/client";
import { memeTokenAbi } from "./abi";
import { launcherAddresses, robinhood } from "./chain";
import { evmClient } from "./client";
import { decodeLauncherLogs, groupLogsByTx, summarizeLaunch } from "./decode";

export interface RegisteredMeta {
  image?: string | null;
  description?: string | null;
  website?: string | null;
  twitter?: string | null;
  telegram?: string | null;
}

/** ETH/USD from Coinbase (uncached; jobs). */
export async function fetchEthPriceUsd(): Promise<number> {
  const res = await fetch("https://api.coinbase.com/v2/prices/ETH-USD/spot", { cache: "no-store" });
  const data = (await res.json()) as { data?: { amount?: string } };
  const p = Number(data.data?.amount);
  if (!Number.isFinite(p) || p <= 0) throw new Error("no ETH price");
  return p;
}

async function readOnChainMeta(token: Address) {
  const c = evmClient();
  try {
    const [logo, description, website, socials] = await Promise.all([
      c.readContract({ address: token, abi: memeTokenAbi, functionName: "logo" }),
      c.readContract({ address: token, abi: memeTokenAbi, functionName: "description" }),
      c.readContract({ address: token, abi: memeTokenAbi, functionName: "website" }),
      c.readContract({ address: token, abi: memeTokenAbi, functionName: "socials" }),
    ]);
    return { logo: logo || null, description: description || null, website: website || null, socials: socials || null };
  } catch {
    return null;
  }
}

function ipfsToHttp(uri: string | null): string | null {
  if (!uri) return null;
  if (uri.startsWith("ipfs://")) return `https://ipfs.coinblast.fun/ipfs/${uri.slice(7)}`;
  return uri;
}

/**
 * Upsert everything a set of launcher logs describes. `meta` (from our own
 * launch flow) wins over on-chain metadata; `blockTime` resolves timestamps.
 */
export async function upsertFromLogs(
  logs: readonly Log[],
  blockTime: (block: bigint) => Promise<Date>,
  meta: Record<string, RegisteredMeta> = {},
  ethUsd?: number
): Promise<{ tokens: string[]; fees: number }> {
  const db = getDb();
  const groups = groupLogsByTx(decodeLauncherLogs(logs, launcherAddresses()));
  const out = { tokens: [] as string[], fees: 0 };
  for (const g of groups) {
    const s = summarizeLaunch(g);
    if (!s) continue;
    const mint = s.token.toLowerCase();
    const at = await blockTime(g.blockNumber);
    const own = meta[mint] ?? null;
    const [existing] = await db.select({ mint: schema.tokens.mint, image: schema.tokens.image }).from(schema.tokens).where(eq(schema.tokens.mint, mint)).limit(1);
    const onchain = own?.image && own.description !== undefined ? null : await readOnChainMeta(s.token);
    const image = own?.image ?? ipfsToHttp(onchain?.logo ?? null) ?? existing?.image ?? "";
    const base = {
      chain: "robinhood",
      chainId: robinhood.chainId,
      kind: "curve",
      provider: "uniswap-v4",
      network: "mainnet-beta",
      status: "live",
      poolId: s.poolId,
      dexPoolId: s.poolId,
      quoteMint: "ETH",
      createTxHash: g.txHash,
      createdBlock: g.blockNumber,
      positionTokenId: s.positionTokenId?.toString() ?? null,
      lockContract: s.lockContract?.toLowerCase() ?? null,
      lockedUntil: s.lockUnlockTime ? new Date(Number(s.lockUnlockTime) * 1000) : null,
      lpFee: s.fee,
      onchainCreator: s.creator.toLowerCase(),
    };
    if (existing) {
      await db.update(schema.tokens).set({ ...base, image }).where(eq(schema.tokens.mint, mint));
    } else {
      await db.insert(schema.tokens).values({
        mint,
        creator: s.creator.toLowerCase(),
        name: s.name,
        symbol: s.symbol,
        image,
        description: own?.description ?? onchain?.description ?? null,
        website: own?.website ?? onchain?.website ?? null,
        twitter: own?.twitter ?? onchain?.socials ?? null,
        telegram: own?.telegram ?? null,
        supply: (s.totalSupply / 10n ** BigInt(s.decimals)).toString(),
        decimals: s.decimals,
        createdAt: at,
        ...base,
      });
    }
    out.tokens.push(mint);
    if (s.creationFeeWei > 0n) {
      const sig = `${g.txHash}:creation`;
      const usd = ethUsd ? (Number(s.creationFeeWei) / 1e18) * ethUsd : null;
      await db
        .insert(schema.feeClaims)
        .values({ id: randomUUID(), source: "evm_creation_fee", network: "robinhood", wallet: "treasury", quoteMint: "ETH", amount: s.creationFeeWei, amountUsd: usd, signature: sig, claimedAt: at })
        .onConflictDoNothing();
      out.fees++;
    }
  }
  return out;
}
