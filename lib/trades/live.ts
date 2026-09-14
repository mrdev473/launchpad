/** Live trades for a launch row: resolves the pool identity once (authority PDA, launcher) and reads the chain. */

import { PublicKey } from "@solana/web3.js";
import type { Launch } from "@/lib/launches";
import { LAUNCHLAB_PROGRAM_ID } from "@/lib/launchlab/config";
import { SOL_MINT } from "@/lib/quotes/list";
import { serverConnection } from "@/lib/server-rpc";
import type { TradeRow } from "@/lib/token-data";
import { fetchTradesRpc } from "@/lib/trades/rpc";

let authorityCache: { network: string; key: string } | null = null;
async function launchpadAuthority(network: Launch["network"]): Promise<string> {
  if (authorityCache?.network === network) return authorityCache.key;
  const { getPdaLaunchpadAuth } = await import("@raydium-io/raydium-sdk-v2");
  const key = getPdaLaunchpadAuth(new PublicKey(LAUNCHLAB_PROGRAM_ID[network])).publicKey.toBase58();
  authorityCache = { network, key };
  return key;
}

export async function getLiveTrades(launch: Launch, limit = 40): Promise<TradeRow[]> {
  if (!launch.poolId) return [];
  const authority = await launchpadAuthority(launch.network);
  return fetchTradesRpc(serverConnection(launch.network), {
    poolId: launch.poolId,
    mint: launch.mint,
    quoteMint: launch.quoteMint ?? SOL_MINT,
    authority,
    launcher: process.env.NEXT_PUBLIC_LAUNCHER_WALLET ?? null,
    creator: launch.creator,
  }, limit);
}
