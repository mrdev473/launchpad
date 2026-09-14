/**
 * Launch a coin on the bonding curve — client side of the StonkFun-style
 * flow (docs/phantom-signing.md explains why the wallet never signs the
 * pool creation itself):
 *   upload logo + metadata → /api/launch/prepare → the wallet signs ONE
 *   plain SOL payment → /api/launch/submit creates the pool + first buy
 *   and hands the tokens over.
 */

import { LAMPORTS_PER_SOL, Transaction, type Connection } from "@solana/web3.js";
import { rawAmount } from "@/lib/curve/math";
import { addMyToken } from "@/lib/my-tokens";
import type { Network } from "@/lib/network";
import { friendlyTxError, sendWithWallet, type WalletLike } from "@/lib/send";
import { resizeLogo, uploadBlob, uploadMetadataJson } from "@/lib/upload";

/** Rent + fees charged with the payment (mirrors LAUNCH_RENT_LAMPORTS). */
export const CURVE_LAUNCH_RENT_SOL = 0.03;

export type CurveLaunchPhase =
  | "uploading"
  | "preparing"
  | "signing"
  | "confirming"
  | "creating"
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
  /** Quote asset mint (SOL when omitted). */
  quoteMint?: string;
}

export interface CurveLaunchResult {
  mint: string;
  poolId: string;
  /** Pool creation signature (by our launcher). */
  signature: string;
  paymentSignature: string;
  logoUrl: string;
}

export async function launchOnCurve(p: {
  connection: Connection;
  wallet: WalletLike;
  network: Network;
  input: CurveLaunchInput;
  onPhase: (phase: CurveLaunchPhase) => void;
}): Promise<CurveLaunchResult> {
  const { connection, wallet, network, input, onPhase } = p;
  const name = input.name.trim();
  const symbol = input.symbol.trim().toUpperCase();
  const firstBuyLamports = rawAmount(input.firstBuySol || 0, 9);

  const balance = await connection.getBalance(wallet.publicKey);
  const needed = Number(firstBuyLamports) / LAMPORTS_PER_SOL + CURVE_LAUNCH_RENT_SOL + 0.001;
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

  onPhase("preparing");
  const prepRes = await fetch("/api/launch/prepare", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      creator: wallet.publicKey.toBase58(),
      name,
      symbol,
      uri,
      image: logoUrl,
      description: input.description.trim() || undefined,
      website: extensions.website,
      twitter: extensions.twitter,
      telegram: extensions.telegram,
      firstBuyLamports: firstBuyLamports.toString(),
      quoteMint: input.quoteMint,
    }),
  });
  const prep = await prepRes.json();
  if (!prepRes.ok) throw new Error(prep.error ?? "Could not prepare the launch");
  const paymentTx = Transaction.from(Buffer.from(prep.paymentTxBase64, "base64"));

  onPhase("signing");
  let paymentSignature: string;
  try {
    paymentSignature = await sendWithWallet({
      connection,
      wallet,
      transaction: paymentTx,
      onSent: () => onPhase("confirming"),
      errorLabel: "Payment failed",
    });
  } catch (e) {
    throw new Error(friendlyTxError(e));
  }

  onPhase("creating");
  let result: { mint: string; poolId: string; createSig: string } | null = null;
  let lastError = "";
  // The pool creation takes ~20–40 s; retry the submit while the payment is
  // still being indexed, but never after a definitive failure.
  for (let attempt = 0; attempt < 3 && !result; attempt++) {
    const res = await fetch("/api/launch/submit", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: prep.id, signature: paymentSignature }),
    });
    const body = await res.json().catch(() => ({}));
    if (res.ok) {
      result = body;
      break;
    }
    lastError = body.error ?? `HTTP ${res.status}`;
    if (res.status !== 422 || !/not found yet/i.test(lastError)) break;
    await new Promise((r) => setTimeout(r, 3000));
  }
  if (!result) throw new Error(lastError || "Launch failed");

  onPhase("registering");
  addMyToken({ mint: result.mint, name, symbol, image: logoUrl, network, createdAt: Date.now() });
  return { mint: result.mint, poolId: result.poolId, signature: result.createSig, paymentSignature, logoUrl };
}
