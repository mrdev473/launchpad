/**
 * Create a Meteora DBC partner config for one quote asset (mainnet, real SOL).
 *
 *   LAUNCHLAB_ALLOW_MAINNET=1 npx dotenv -e .env.local -- npx tsx scripts/dbc/create-config.ts \
 *     --quote <mint> --decimals 6 --usd 1.00 [--badge <tokenBadge>]
 *
 * Signs with the admin keypair (LAUNCHLAB_ADMIN_KEYPAIR_MAINNET). Fee claimer =
 * the claimer wallet (CLAIMER_KEYPAIR_MAINNET's pubkey), leftover receiver =
 * the treasury. Prints the config address to put in lib/quotes/list.ts.
 */

import { readFileSync } from "fs";
import { Keypair, PublicKey } from "@solana/web3.js";
import { buildQuoteConfig } from "../../lib/curve/dbc-config";
import { serverConnection } from "../../lib/server-rpc";
import { signSendConfirmServer } from "../../lib/server/send";

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}
function keypairFrom(file: string): Keypair {
  return Keypair.fromSecretKey(Uint8Array.from(JSON.parse(readFileSync(file, "utf8"))));
}

async function main() {
  if (process.env.LAUNCHLAB_ALLOW_MAINNET !== "1") throw new Error("set LAUNCHLAB_ALLOW_MAINNET=1 to run against mainnet");
  const quote = new PublicKey(arg("quote") ?? "");
  const decimals = Number(arg("decimals"));
  const usd = Number(arg("usd"));
  const badge = arg("badge") ? new PublicKey(arg("badge")!) : undefined;
  if (!Number.isInteger(decimals) || !(usd > 0)) throw new Error("--decimals and --usd required");
  const admin = keypairFrom(process.env.LAUNCHLAB_ADMIN_KEYPAIR_MAINNET!);
  const claimer = keypairFrom(process.env.CLAIMER_KEYPAIR_MAINNET!);
  const treasury = new PublicKey(process.env.TREASURY_WALLET || process.env.TREASURY_WALLET_MAINNET!);
  const connection = serverConnection("mainnet-beta");
  const { DynamicBondingCurveClient } = await import("@meteora-ag/dynamic-bonding-curve-sdk");
  const client = DynamicBondingCurveClient.create(connection, "confirmed");

  const params = buildQuoteConfig({ quoteDecimals: decimals, quoteUsd: usd });
  const config = Keypair.generate();
  console.log("quote", quote.toBase58(), "decimals", decimals, "usd", usd);
  console.log("config", config.publicKey.toBase58(), "| graduation threshold (quote units):", Number(params.migrationQuoteThreshold.toString()) / 10 ** decimals);
  const tx = await client.partner.createConfig({
    ...params,
    config: config.publicKey,
    feeClaimer: claimer.publicKey,
    leftoverReceiver: treasury,
    quoteMint: quote,
    payer: admin.publicKey,
    ...(badge ? { tokenBadge: badge } : {}),
  });
  const { blockhash } = await connection.getLatestBlockhash("confirmed");
  tx.feePayer = admin.publicKey;
  tx.recentBlockhash = blockhash;
  const sig = await signSendConfirmServer(connection, tx, [admin, config]);
  console.log("created:", sig);
  console.log(`\nAdd to lib/quotes/list.ts:  dbcConfig: "${config.publicKey.toBase58()}"`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
