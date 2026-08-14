import { LAMPORTS_PER_SOL } from "@solana/web3.js";

/**
 * Turn a failed simulateTransaction result into a message a human can act
 * on. The full logs still land in the console for debugging.
 */
export function explainSimulationError(
  err: unknown,
  logs: string[] | null | undefined
): string {
  if (logs?.length) console.error(`Simulation logs:\n${logs.join("\n")}`);

  // A fee payer with zero SOL does not exist on-chain at all.
  if (err === "AccountNotFound")
    return "Your wallet has no SOL — an empty Solana account doesn't exist on-chain yet. Fund the wallet and try again.";

  for (const line of logs ?? []) {
    const short = /insufficient lamports (\d+), need (\d+)/.exec(line);
    if (short) {
      const missing = (Number(short[2]) - Number(short[1])) / LAMPORTS_PER_SOL;
      return `Not enough SOL in your wallet — you're about ${missing.toFixed(
        3
      )} SOL short. Top up and try again.`;
    }
    if (/insufficient funds for rent/i.test(line))
      return "Not enough SOL in your wallet to cover Solana's rent for the new accounts. Top up and try again.";
  }

  return `This transaction would fail on-chain, so it was not sent to your wallet (${JSON.stringify(
    err
  )}). The full simulation logs are in the browser console.`;
}

/**
 * A transaction that failed after broadcast: simulation passed but the chain
 * rejected it. Failed transactions only cost the small network fee.
 */
export function explainTransactionFailure(err: unknown): string {
  console.error("Transaction failed on-chain:", err);
  return "The transaction failed on-chain after it was sent — only the small network fee was spent. Please try again.";
}
