/**
 * Launch a coin on the bonding curve: upload logo + metadata, build the
 * create(+first buy) transaction(s) with the curve provider, sign them in
 * the user's wallet, then register the pool with our API (which verifies
 * it on-chain before writing anything).
 */

import type { Connection } from "@solana/web3.js";
import { LAMPORTS_PER_SOL } from "@solana/web3.js";
import { curveProvider } from "@/lib/curve/launchlab";
import { rawAmount } from "@/lib/curve/math";
import { DEFAULT_SLIPPAGE_BPS } from "@/lib/curve/params";
import { addMyToken } from "@/lib/my-tokens";
import type { Network } from "@/lib/network";
import { friendlyTxError, sendWithWallet, type WalletLike } from "@/lib/send";
import { resizeLogo, uploadBlob, uploadMetadataJson } from "@/lib/upload";

/** Rough rent for mint + pool + vaults + metadata, shown in the UI and
 *  used for the balance pre-check. */
export const CURVE_LAUNCH_RENT_SOL = 0.03;

export type CurveLaunchPhase =
  | "uploading"
  | "building"
  | "signing"
  | "confirming"
  | "signing-buy"
  | "confirming-buy"
  | "registering";

export interface CurveLaunchInput {
  name: string;
  symbol: string;
  description: string;
  website: string;
  twitter: string;
  telegram: string;
  logoFile: File;
  /** Creator's first buy in SOL; 0 = none. */
  firstBuySol: number;
}

export interface CurveLaunchResult {
  mint: string;
  poolId: string;
  /** Creation transaction signature. */
  signature: string;
  buySignature?: string;
  logoUrl: string;
}

export async function launchOnCurve(p: {
  connection: Connection;
  wallet: WalletLike;
  network: Network;
  input: CurveLaunchInput;
  onPhase: (phase: CurveLaunchPhase, signature?: string) => void;
}): Promise<CurveLaunchResult> {
  const { connection, wallet, network, input, onPhase } = p;
  const name = input.name.trim();
  const symbol = input.symbol.trim().toUpperCase();
  const firstBuyQuote = rawAmount(input.firstBuySol || 0, 9);

  const balance = await connection.getBalance(wallet.publicKey);
  const needed = Number(firstBuyQuote) / LAMPORTS_PER_SOL + CURVE_LAUNCH_RENT_SOL;
  if (balance < needed * LAMPORTS_PER_SOL) {
    throw new Error(
      `Not enough SOL: this launch needs ~${needed.toFixed(3)} SOL (first buy + rent) but your wallet has ${(balance / LAMPORTS_PER_SOL).toFixed(3)} SOL.`
    );
  }

  onPhase("uploading");
  const logoUrl = await uploadBlob(await resizeLogo(input.logoFile));
  const extensions: Record<string, string> = {};
  if (input.website.trim()) extensions.website = input.website.trim();
  if (input.twitter.trim()) extensions.twitter = input.twitter.trim();
  if (input.telegram.trim()) extensions.telegram = input.telegram.trim();
  const uri = await uploadMetadataJson({
    name,
    symbol,
    description: input.description.trim(),
    image: logoUrl,
    ...(Object.keys(extensions).length ? { extensions } : {}),
  });

  onPhase("building");
  const provider = curveProvider(network);
  const { transactions, extraSigners, mint, poolId } = await provider.createPoolTx({
    connection,
    owner: wallet.publicKey,
    name,
    symbol,
    uri,
    firstBuyQuote,
    slippageBps: DEFAULT_SLIPPAGE_BPS,
  });

  let signature = "";
  let buySignature: string | undefined;
  try {
    for (let i = 0; i < transactions.length; i++) {
      const isCreate = i === 0;
      onPhase(isCreate ? "signing" : "signing-buy");
      const sig = await sendWithWallet({
        connection,
        wallet,
        transaction: transactions[i],
        extraSigners: extraSigners[i],
        onSent: () => onPhase(isCreate ? "confirming" : "confirming-buy"),
        errorLabel: isCreate ? "Launch failed" : "First buy failed",
      });
      if (isCreate) signature = sig;
      else buySignature = sig;
    }
  } catch (e) {
    // The pool may already exist if the create tx landed and the buy failed;
    // registering it below is still correct in that case.
    if (!signature) throw new Error(friendlyTxError(e));
    console.error("first buy failed after creation", e);
  }

  onPhase("registering");
  addMyToken({
    mint: mint.toBase58(),
    name,
    symbol,
    image: logoUrl,
    network,
    createdAt: Date.now(),
  });
  const res = await fetch("/api/tokens", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      mint: mint.toBase58(),
      poolId: poolId.toBase58(),
      creator: wallet.publicKey.toBase58(),
      name,
      symbol,
      image: logoUrl,
      description: input.description.trim() || undefined,
      website: extensions.website,
      twitter: extensions.twitter,
      telegram: extensions.telegram,
      network,
      signature,
    }),
  }).catch(() => null);
  if (!res || !res.ok) {
    // The coin exists on-chain regardless; the registry can be backfilled.
    console.error("token registration failed", res && (await res.text()));
  }

  return { mint: mint.toBase58(), poolId: poolId.toBase58(), signature, buySignature, logoUrl };
}
