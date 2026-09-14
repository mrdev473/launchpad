import { NextRequest, NextResponse } from "next/server";
import type { Hex } from "viem";
import { evmClient } from "@/lib/evm/client";
import { fetchEthPriceUsd, upsertFromLogs } from "@/lib/evm/index";
import { isEvmAddress } from "@/lib/evm/chain";

export const runtime = "nodejs";
export const maxDuration = 60;

/**
 * After a Robinhood launch the browser posts the tx hash (+ the off-chain
 * metadata it uploaded). We read the receipt ourselves — nothing from the
 * client is trusted — and register the coin so it shows up immediately;
 * the indexer reconciles later.
 */
export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => ({}))) as { txHash?: string; token?: string; image?: string; description?: string; website?: string; twitter?: string; telegram?: string };
  if (typeof body.txHash !== "string" || !/^0x[0-9a-fA-F]{64}$/.test(body.txHash)) {
    return NextResponse.json({ error: "txHash required" }, { status: 400 });
  }
  const client = evmClient();
  let receipt;
  try {
    receipt = await client.waitForTransactionReceipt({ hash: body.txHash as Hex, timeout: 45_000 });
  } catch {
    return NextResponse.json({ error: "Transaction not found yet" }, { status: 422 });
  }
  if (receipt.status !== "success") return NextResponse.json({ error: "Transaction failed on-chain" }, { status: 422 });
  const block = await client.getBlock({ blockNumber: receipt.blockNumber, includeTransactions: false });
  const at = new Date(Number(block.timestamp) * 1000);
  const token = typeof body.token === "string" && isEvmAddress(body.token) ? body.token.toLowerCase() : null;
  const meta = token
    ? { [token]: { image: body.image ?? null, description: body.description ?? null, website: body.website ?? null, twitter: body.twitter ?? null, telegram: body.telegram ?? null } }
    : {};
  const ethUsd = await fetchEthPriceUsd().catch(() => undefined);
  const result = await upsertFromLogs(receipt.logs, async () => at, meta, ethUsd);
  if (!result.tokens.length) return NextResponse.json({ error: "No launch found in that transaction" }, { status: 422 });
  return NextResponse.json({ mint: result.tokens[0] });
}
