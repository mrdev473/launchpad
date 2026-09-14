/**
 * Jupiter swap (graduated coins): quote + a ready-to-sign versioned
 * transaction. Used only once a coin trades in a regular pool; on the curve
 * we build the trade ourselves (lib/curve/launchlab.ts).
 */

import { VersionedTransaction } from "@solana/web3.js";

const BASE = "https://lite-api.jup.ag/swap/v1";
export const WSOL_MINT = "So11111111111111111111111111111111111111112";

export interface JupQuote {
  inputMint: string;
  outputMint: string;
  inAmount: string;
  outAmount: string;
  otherAmountThreshold: string;
  priceImpactPct: string;
  slippageBps: number;
  routePlan: { swapInfo: { label: string } }[];
}

export async function jupiterQuote(p: { inputMint: string; outputMint: string; amount: bigint; slippageBps: number }): Promise<JupQuote> {
  const url = `${BASE}/quote?inputMint=${p.inputMint}&outputMint=${p.outputMint}&amount=${p.amount.toString()}&slippageBps=${p.slippageBps}`;
  const res = await fetch(url);
  const data = (await res.json()) as JupQuote & { error?: string };
  if (!res.ok || data.error) throw new Error(data.error === "No routes found" ? "No trading route found for that amount." : (data.error ?? "Quote failed"));
  return data;
}

export async function jupiterSwapTx(quote: JupQuote, userPublicKey: string): Promise<VersionedTransaction> {
  const res = await fetch(`${BASE}/swap`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      quoteResponse: quote,
      userPublicKey,
      wrapAndUnwrapSol: true,
      dynamicComputeUnitLimit: true,
      dynamicSlippage: false,
      prioritizationFeeLamports: { priorityLevelWithMaxLamports: { maxLamports: 1_000_000, priorityLevel: "high" } },
    }),
  });
  const data = (await res.json()) as { swapTransaction?: string; error?: string };
  if (!res.ok || !data.swapTransaction) throw new Error(data.error ?? "Could not build the swap");
  return VersionedTransaction.deserialize(Buffer.from(data.swapTransaction, "base64"));
}
