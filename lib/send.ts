/**
 * Sign a transaction in the user's wallet and get it on-chain, the way
 * Phantom wants it: simulate first (a failing tx must never reach the wallet
 * or Phantom shows its malicious-dApp warning), the wallet signs BEFORE any
 * extra keypair (e.g. a new mint), then broadcast and confirm by polling.
 * Shared by the curve launch/trade flows and the existing pool flow.
 */

import {
  Connection,
  Keypair,
  Transaction,
  VersionedTransaction,
  type PublicKey,
  type SendOptions,
} from "@solana/web3.js";
import { explainSimulationError, explainTransactionFailure } from "@/lib/simulation-error";

export interface WalletLike {
  publicKey: PublicKey;
  signTransaction?: <T extends Transaction | VersionedTransaction>(tx: T) => Promise<T>;
  sendTransaction: (
    tx: Transaction | VersionedTransaction,
    connection: Connection,
    options?: SendOptions & { signers?: Keypair[] }
  ) => Promise<string>;
}

export interface SendParams {
  connection: Connection;
  wallet: WalletLike;
  transaction: Transaction | VersionedTransaction;
  extraSigners?: Keypair[];
  /** Called with the signature as soon as it is broadcast (before confirmation). */
  onSent?: (signature: string) => void;
  errorLabel?: string;
  timeoutMs?: number;
}

export async function simulateOrExplain(
  connection: Connection,
  tx: Transaction | VersionedTransaction
): Promise<void> {
  const sim =
    tx instanceof VersionedTransaction
      ? await connection.simulateTransaction(tx, { sigVerify: false, replaceRecentBlockhash: true })
      : await connection.simulateTransaction(tx);
  if (sim.value.err) {
    throw new Error(explainSimulationError(sim.value.err, sim.value.logs));
  }
}

/** Poll signature status until confirmed; throws on failure or timeout. */
export async function confirmByPolling(
  connection: Connection,
  signature: string,
  timeoutMs = 90_000
): Promise<void> {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    const { value } = await connection.getSignatureStatuses([signature]);
    const st = value[0];
    if (st?.err) throw new Error(explainTransactionFailure(st.err));
    if (st && (st.confirmationStatus === "confirmed" || st.confirmationStatus === "finalized")) return;
    await new Promise((r) => setTimeout(r, 1500));
  }
  throw new Error(
    "The transaction was sent but not confirmed in time. Check your wallet activity before retrying."
  );
}

export async function sendWithWallet(p: SendParams): Promise<string> {
  const label = p.errorLabel ?? "Transaction failed";
  try {
    await simulateOrExplain(p.connection, p.transaction);
  } catch (e) {
    throw new Error(`${label} — ${e instanceof Error ? e.message : String(e)}`);
  }

  let signature: string;
  const extra = p.extraSigners ?? [];
  if (p.wallet.signTransaction) {
    // Wallet first, extra keypairs after (Phantom's multi-signer guidance).
    const signed = await p.wallet.signTransaction(p.transaction);
    if (extra.length) {
      if (signed instanceof VersionedTransaction) signed.sign(extra);
      else signed.partialSign(...extra);
    }
    signature = await p.connection.sendRawTransaction(signed.serialize(), {
      skipPreflight: true, // already simulated
      maxRetries: 3,
    });
  } else {
    signature = await p.wallet.sendTransaction(p.transaction, p.connection, {
      signers: extra,
    });
  }
  p.onSent?.(signature);
  await confirmByPolling(p.connection, signature, p.timeoutMs);
  return signature;
}

/** Map wallet rejections to a friendly message; rethrow everything else. */
export function friendlyTxError(e: unknown): string {
  const message = e instanceof Error ? e.message : String(e);
  return /reject|cancel|declin|denied/i.test(message)
    ? "You declined the transaction in your wallet."
    : message;
}
