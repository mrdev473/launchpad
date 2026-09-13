/**
 * End-to-end check of the server-side launch, playing the USER with a local
 * keypair: prepare → sign the payment → submit → verify on-chain + API.
 *
 *   npm run launchlab:e2e-server-launch -- --api http://localhost:3126 --buy 0.005
 */

import { readFileSync } from "fs";
import path from "path";
import { Connection, Keypair, LAMPORTS_PER_SOL, PublicKey, Transaction } from "@solana/web3.js";
import { LaunchLabProvider } from "../../lib/curve/launchlab";
import { SITE_ORIGIN } from "../../lib/server-rpc";
import { parseArgs, rpcUrl, signSendConfirm } from "./sdk";

async function main() {
  const args = parseArgs();
  const api = args.values.get("api") ?? "http://localhost:3000";
  const buySol = Number(args.values.get("buy") ?? "0.005");
  const userFile = args.values.get("user") ?? process.env.LAUNCHLAB_ADMIN_KEYPAIR_MAINNET ?? "keys/admin-mainnet.json";
  const user = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(readFileSync(path.resolve(userFile), "utf8"))));
  const connection = new Connection(rpcUrl("mainnet-beta"), { commitment: "confirmed", httpHeaders: { Origin: SITE_ORIGIN } });
  const n = Date.now() % 1000;
  const name = `CB Server Test ${n}`;
  const symbol = `CBS${n}`;
  console.log(`user ${user.publicKey.toBase58().slice(0, 6)} balance ${(await connection.getBalance(user.publicKey)) / LAMPORTS_PER_SOL} SOL; launching "${name}" via ${api}`);

  const prep = await (await fetch(`${api}/api/launch/prepare`, {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ creator: user.publicKey.toBase58(), name, symbol, uri: "https://coinblast.fun/icon.svg", image: "https://coinblast.fun/icon.svg", description: "server-side launch e2e — ignore", firstBuyLamports: String(Math.round(buySol * LAMPORTS_PER_SOL)) }),
  })).json();
  if (!prep.id) throw new Error(`prepare failed: ${JSON.stringify(prep)}`);
  console.log(`prepared ${prep.id}: cost ${Number(prep.costLamports) / LAMPORTS_PER_SOL} SOL to launcher ${prep.launcher.slice(0, 6)}`);

  const tx = Transaction.from(Buffer.from(prep.paymentTxBase64, "base64"));
  const paySig = await signSendConfirm(connection, tx, user);
  console.log(`payment confirmed ${paySig}`);

  let body: Record<string, unknown> = {};
  for (let attempt = 0; attempt < 4; attempt++) {
    const res = await fetch(`${api}/api/launch/submit`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id: prep.id, signature: paySig }) });
    body = await res.json();
    console.log(`submit attempt ${attempt + 1}: HTTP ${res.status} ${JSON.stringify(body).slice(0, 200)}`);
    if (res.ok || !/not found yet/i.test(String(body.error))) break;
    await new Promise((r) => setTimeout(r, 3000));
  }
  if (!body.mint) throw new Error("launch did not complete");

  const provider = new LaunchLabProvider("mainnet-beta", process.env.NEXT_PUBLIC_LAUNCHLAB_PLATFORM_ID!);
  const snap = await provider.readPool(connection, new PublicKey(body.poolId as string));
  console.log(`on-chain pool: raised ${Number(snap!.state.realB) / 1e9} SOL, platform ${snap!.platformId.slice(0, 6)}, creator(on-chain) ${snap!.creator.slice(0, 6)}`);
  const { getAssociatedTokenAddressSync, getAccount } = await import("@solana/spl-token");
  const ata = getAssociatedTokenAddressSync(new PublicKey(body.mint as string), user.publicKey);
  const acc = await getAccount(connection, ata).catch(() => null);
  console.log(`user token balance: ${acc ? Number(acc.amount) / 1e6 : 0} ${symbol}`);
  const reg = await (await fetch(`${api}/api/launches?scope=all&limit=1`)).json();
  console.log(`registry newest: ${reg.launches?.[0]?.name} (${reg.launches?.[0]?.kind})`);
}

main().then(() => process.exit(0)).catch((e) => { console.error(e); process.exit(1); });
