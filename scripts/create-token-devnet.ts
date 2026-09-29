/**
 * End-to-end devnet test of the token-creation transaction.
 *
 * Creates a throwaway keypair (persisted next to this script so re-runs reuse
 * airdropped SOL), builds the exact same transaction the website builds, sends
 * it, then reads the mint back from chain to verify metadata, supply, and
 * revoked authorities.
 *
 * Run: npx tsx scripts/create-token-devnet.ts
 */
import { readFileSync, writeFileSync, existsSync } from "fs";
import path from "path";
import {
  Connection,
  Keypair,
  LAMPORTS_PER_SOL,
  clusterApiUrl,
  sendAndConfirmTransaction,
} from "@solana/web3.js";
import { TOKEN_2022_PROGRAM_ID, getMint, getTokenMetadata } from "@solana/spl-token";
import { buildCreateTokenTransaction } from "../lib/token";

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
  const endpoint = process.env.NEXT_PUBLIC_RPC_DEVNET ?? clusterApiUrl("devnet");
  const connection = new Connection(endpoint, "confirmed");
  const payer = loadOrCreateKeypair();
  console.log(`Payer:  ${payer.publicKey.toBase58()}`);

  let balance = await connection.getBalance(payer.publicKey);
  console.log(`Balance: ${balance / LAMPORTS_PER_SOL} SOL`);

  if (balance < 0.05 * LAMPORTS_PER_SOL) {
    console.log("Requesting 1 SOL airdrop from devnet faucet…");
    const sig = await connection.requestAirdrop(payer.publicKey, LAMPORTS_PER_SOL);
    const latest = await connection.getLatestBlockhash();
    await connection.confirmTransaction({ signature: sig, ...latest }, "confirmed");
    balance = await connection.getBalance(payer.publicKey);
    console.log(`Balance after airdrop: ${balance / LAMPORTS_PER_SOL} SOL`);
  }

  const { transaction, mintKeypair, mint, tokenAccount } =
    await buildCreateTokenTransaction(connection, {
      payer: payer.publicKey,
      name: "Devnet Test Doge",
      symbol: "TDOGE",
      uri: "https://example.com/tdoge.json",
      decimals: 9,
      supply: 1_000_000_000n,
      revokeMintAuthority: true,
      revokeFreezeAuthority: true,
      revokeUpdateAuthority: true,
      additionalMetadata: [
        ["description", "End-to-end test token"],
        ["website", "https://example.com"],
      ],
    });

  console.log(`Mint:   ${mint.toBase58()}`);
  const signature = await sendAndConfirmTransaction(
    connection,
    transaction,
    [payer, mintKeypair],
    { commitment: "confirmed" }
  );
  console.log(`Tx:     ${signature}`);
  console.log(`        https://solscan.io/tx/${signature}?cluster=devnet`);

  // ——— Verify on-chain state ———
  const mintInfo = await getMint(connection, mint, "confirmed", TOKEN_2022_PROGRAM_ID);
  const metadata = await getTokenMetadata(connection, mint, "confirmed", TOKEN_2022_PROGRAM_ID);
  const ata = await connection.getTokenAccountBalance(tokenAccount, "confirmed");

  const checks: [string, boolean, string][] = [
    ["supply minted", mintInfo.supply === 1_000_000_000n * 10n ** 9n, String(mintInfo.supply)],
    ["holder balance", ata.value.uiAmountString === "1000000000", String(ata.value.uiAmountString)],
    ["mint authority revoked", mintInfo.mintAuthority === null, String(mintInfo.mintAuthority)],
    ["freeze authority none", mintInfo.freezeAuthority === null, String(mintInfo.freezeAuthority)],
    ["metadata name", metadata?.name === "Devnet Test Doge", String(metadata?.name)],
    ["metadata symbol", metadata?.symbol === "TDOGE", String(metadata?.symbol)],
    ["metadata uri", metadata?.uri === "https://example.com/tdoge.json", String(metadata?.uri)],
    [
      "additional fields",
      metadata?.additionalMetadata.length === 2,
      JSON.stringify(metadata?.additionalMetadata),
    ],
    [
      "update authority revoked",
      !metadata?.updateAuthority,
      String(metadata?.updateAuthority),
    ],
  ];

  let failed = 0;
  for (const [label, ok, actual] of checks) {
    console.log(`${ok ? "✅" : "❌"} ${label}${ok ? "" : ` — got: ${actual}`}`);
    if (!ok) failed++;
  }

  if (failed > 0) {
    console.error(`\n${failed} check(s) failed`);
    process.exit(1);
  }
  console.log("\nAll checks passed 🎉");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
