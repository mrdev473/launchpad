/**
 * Headless end-to-end check of the curve launch path on mainnet: creates a
 * clearly-named test coin from the admin keypair (with a small first buy),
 * exactly as the browser flow would, then registers it with the live API.
 *
 *   LAUNCHLAB_ALLOW_MAINNET=1 npm run launchlab:launch-test-coin -- --buy 0.01 --api https://www.coinblast.fun
 */

import { Keypair, LAMPORTS_PER_SOL, VersionedTransaction } from "@solana/web3.js";
import { LaunchLabProvider } from "../../lib/curve/launchlab";
import { rawAmount } from "../../lib/curve/math";
import { DEFAULT_SLIPPAGE_BPS } from "../../lib/curve/params";
import { guardNetwork, loadAdminKeypair, parseArgs, rpcUrl, short, signSendConfirm } from "./sdk";
import { Connection } from "@solana/web3.js";
import { SITE_ORIGIN } from "../../lib/server-rpc";

async function main() {
  const args = parseArgs();
  const network = args.network === "devnet" ? "devnet" : "mainnet-beta";
  guardNetwork(network);
  const buySol = Number(args.values.get("buy") ?? "0.01");
  const api = args.values.get("api") ?? "http://localhost:3000";
  const n = Number(args.values.get("n") ?? Date.now() % 1000);
  const name = `CB Test ${n}`;
  const symbol = `CBT${n}`.slice(0, 10);

  const platformId = process.env[`NEXT_PUBLIC_LAUNCHLAB_PLATFORM_ID`] || process.env[`LAUNCHLAB_PLATFORM_ID_${network === "devnet" ? "DEVNET" : "MAINNET"}`];
  if (!platformId) throw new Error("platform id env not set");
  const provider = new LaunchLabProvider(network, platformId);
  const admin: Keypair = loadAdminKeypair(network);
  const connection = new Connection(rpcUrl(network), { commitment: "confirmed", httpHeaders: { Origin: SITE_ORIGIN } });

  const bal = await connection.getBalance(admin.publicKey);
  console.log(`admin ${short(admin.publicKey)} balance ${bal / LAMPORTS_PER_SOL} SOL; launching "${name}" ($${symbol}) with ${buySol} SOL first buy`);
  if (bal < (buySol + 0.03) * LAMPORTS_PER_SOL) throw new Error("admin wallet balance too low");

  const uri = "https://coinblast.fun/icon.svg"; // test coin: no metadata upload needed
  const { transactions, extraSigners, mint, poolId } = await provider.createPoolTx({
    connection,
    owner: admin.publicKey,
    name,
    symbol,
    uri,
    firstBuyQuote: rawAmount(buySol, 9),
    slippageBps: DEFAULT_SLIPPAGE_BPS,
  });
  console.log(`mint ${mint.toBase58()} pool ${poolId.toBase58()} (${transactions.length} tx)`);

  let createSig = "";
  for (let i = 0; i < transactions.length; i++) {
    const tx = transactions[i];
    if (extraSigners[i].length) {
      if (tx instanceof VersionedTransaction) tx.sign(extraSigners[i]);
      else tx.partialSign(...extraSigners[i]);
    }
    const sig = await signSendConfirm(connection, tx, admin);
    console.log(`tx ${i + 1}/${transactions.length} confirmed: ${sig}`);
    if (i === 0) createSig = sig;
  }

  const snap = await provider.readPool(connection, poolId);
  if (!snap) throw new Error("pool not readable after launch");
  console.log(`on-chain: realB ${Number(snap.state.realB) / 1e9} SOL raised, realA ${Number(snap.state.realA) / 1e6} tokens sold, platform ${short(snap.platformId)}`);

  const res = await fetch(`${api}/api/tokens`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      mint: mint.toBase58(), poolId: poolId.toBase58(), creator: admin.publicKey.toBase58(),
      name, symbol, image: uri, description: "Headless launch test — ignore.", network, signature: createSig,
    }),
  });
  console.log(`register via ${api}: HTTP ${res.status} ${await res.text()}`);
  console.log(`coin page: ${api}/coin/${mint.toBase58()}`);
  console.log(`raydium:   https://raydium.io/launchpad/token/?mint=${mint.toBase58()}`);
}

main().then(() => process.exit(0)).catch((e) => { console.error(e); process.exit(1); });
