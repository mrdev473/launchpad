/**
 * End-to-end devnet test of the Raydium CPMM pool flow:
 * 1. Creates a fresh Token-2022 coin with the site's own transaction builder.
 * 2. Creates a CPMM pool (token/SOL) with lib/pool.ts, including a platform fee.
 * 3. Verifies the pool account exists on-chain and the creator holds LP tokens.
 *
 * Run: npx tsx scripts/create-pool-devnet.ts
 * Needs ~0.7 devnet SOL (0.15 Raydium fee + rents + 0.2 liquidity + 0.05 fee).
 */
import { readFileSync, writeFileSync, existsSync } from "fs";
import path from "path";
import {
  Connection,
  Keypair,
  LAMPORTS_PER_SOL,
  Transaction,
  VersionedTransaction,
  clusterApiUrl,
  sendAndConfirmTransaction,
} from "@solana/web3.js";
import {
  TOKEN_2022_PROGRAM_ID,
  getAssociatedTokenAddressSync,
} from "@solana/spl-token";
import { buildCreateTokenTransaction } from "../lib/token";
import { createCpmmPool } from "../lib/pool";

const KEYPAIR_PATH = path.join(__dirname, ".devnet-test-keypair.json");

function loadOrCreateKeypair(): Keypair {
  if (existsSync(KEYPAIR_PATH)) {
    return Keypair.fromSecretKey(
      Uint8Array.from(JSON.parse(readFileSync(KEYPAIR_PATH, "utf8")))
    );
  }
  const kp = Keypair.generate();
  writeFileSync(KEYPAIR_PATH, JSON.stringify(Array.from(kp.secretKey)));
  return kp;
}

async function main() {
  const endpoint =
    process.env.NEXT_PUBLIC_RPC_DEVNET ?? clusterApiUrl("devnet");
  const connection = new Connection(endpoint, "confirmed");
  const payer = loadOrCreateKeypair();
  console.log(`Payer:  ${payer.publicKey.toBase58()}`);

  let balance = await connection.getBalance(payer.publicKey);
  console.log(`Balance: ${balance / LAMPORTS_PER_SOL} SOL`);
  if (balance < 0.7 * LAMPORTS_PER_SOL) {
    console.log("Requesting airdrop…");
    const sig = await connection.requestAirdrop(
      payer.publicKey,
      2 * LAMPORTS_PER_SOL
    );
    const latest = await connection.getLatestBlockhash();
    await connection.confirmTransaction(
      { signature: sig, ...latest },
      "confirmed"
    );
    balance = await connection.getBalance(payer.publicKey);
    console.log(`Balance after airdrop: ${balance / LAMPORTS_PER_SOL} SOL`);
  }

  // ——— 1. Create the token exactly as the site does ———
  const { transaction, mintKeypair, mint } = await buildCreateTokenTransaction(
    connection,
    {
      payer: payer.publicKey,
      name: "Pool Test Doge",
      symbol: "PDOGE",
      uri: "https://example.com/pdoge.json",
      decimals: 9,
      supply: 1_000_000_000n,
      revokeMintAuthority: true,
      revokeFreezeAuthority: true,
      revokeUpdateAuthority: true,
      additionalMetadata: [["description", "CPMM pool e2e test"]],
    }
  );
  const tokenSig = await sendAndConfirmTransaction(
    connection,
    transaction,
    [payer, mintKeypair],
    { commitment: "confirmed" }
  );
  console.log(`Token:  ${mint.toBase58()} (${tokenSig.slice(0, 8)}…)`);

  // ——— 2. Create the CPMM pool ———
  const feeWallet = Keypair.generate();
  const signAllTransactions = async <
    T extends Transaction | VersionedTransaction,
  >(
    txs: T[]
  ): Promise<T[]> => {
    for (const tx of txs) {
      if (tx instanceof VersionedTransaction) tx.sign([payer]);
      else tx.partialSign(payer);
    }
    return txs;
  };

  const result = await createCpmmPool({
    connection,
    owner: payer.publicKey,
    signAllTransactions,
    network: "devnet",
    mint: mint.toBase58(),
    mintDecimals: 9,
    tokenAmount: 500_000_000n * 10n ** 9n, // half the supply
    solAmount: BigInt(Math.round(0.2 * LAMPORTS_PER_SOL)),
    fee: { recipient: feeWallet.publicKey, sol: 0.05 },
  });
  console.log(`Pool:   ${result.poolId}`);
  console.log(`Tx:     ${result.txId}`);

  // ——— 3. Verify on-chain state ———
  const poolInfo = await connection.getAccountInfo(
    new (await import("@solana/web3.js")).PublicKey(result.poolId)
  );
  const lpAta = getAssociatedTokenAddressSync(
    new (await import("@solana/web3.js")).PublicKey(result.lpMint),
    payer.publicKey
  );
  const lpBalance = await connection
    .getTokenAccountBalance(lpAta, "confirmed")
    .catch(() => null);
  const feeBalance = await connection.getBalance(feeWallet.publicKey);

  const checks: [string, boolean, string][] = [
    ["pool account exists", !!poolInfo, String(poolInfo?.owner)],
    [
      "creator holds LP tokens",
      !!lpBalance && Number(lpBalance.value.amount) > 0,
      String(lpBalance?.value.uiAmountString),
    ],
    [
      "platform fee received",
      feeBalance === 0.05 * LAMPORTS_PER_SOL,
      `${feeBalance / LAMPORTS_PER_SOL} SOL`,
    ],
  ];

  let failed = 0;
  for (const [label, ok, actual] of checks) {
    console.log(`${ok ? "✅" : "❌"} ${label}${ok ? "" : ` — got: ${actual}`}`);
    if (!ok) failed++;
  }
  if (failed) {
    console.error(`\n${failed} check(s) failed`);
    process.exit(1);
  }
  console.log("\nAll pool checks passed 🎉");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
