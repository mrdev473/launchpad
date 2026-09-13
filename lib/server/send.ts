/**
 * Server-side send: sign with our keypairs, broadcast, confirm by polling
 * (the origin-restricted Helius key rejects websockets).
 */

import {
  Connection,
  type Signer,
  Transaction,
  VersionedTransaction,
} from "@solana/web3.js";

export async function signSendConfirmServer(
  connection: Connection,
  tx: Transaction | VersionedTransaction,
  signers: Signer[],
  timeoutMs = 90_000
): Promise<string> {
  let raw: Uint8Array;
  if (tx instanceof VersionedTransaction) {
    tx.sign(signers);
    raw = tx.serialize();
  } else {
    // partialSign keeps signatures already present; legacy sign() wipes them.
    tx.partialSign(...signers);
    raw = tx.serialize();
  }
  const sig = await connection.sendRawTransaction(raw, { maxRetries: 3 });
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    const { value } = await connection.getSignatureStatuses([sig]);
    const st = value[0];
    if (st?.err) throw new Error(`transaction ${sig} failed: ${JSON.stringify(st.err)}`);
    if (st && (st.confirmationStatus === "confirmed" || st.confirmationStatus === "finalized")) return sig;
    await new Promise((r) => setTimeout(r, 1500));
  }
  throw new Error(`transaction ${sig} not confirmed after ${timeoutMs / 1000}s`);
}
