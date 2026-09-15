/**
 * Harvest rehearsal: make one small swap on a graduated pool so the locked LP
 * position accrues a fee, wait for Raydium's position API to see it, then run
 * the harvest job with a tiny threshold. Mainnet, real (tiny) money.
 *
 *   DATABASE_URL=<prod> LAUNCHLAB_ALLOW_MAINNET=1 npx dotenv -e .env.local -- npx tsx scripts/test/harvest-once.ts <coinMint> <quoteMint>
 */
import { readFileSync } from "fs";
import { Keypair, PublicKey } from "@solana/web3.js";
import { serverConnection } from "../../lib/server-rpc";
import { signSendConfirmServer } from "../../lib/server/send";
import { jupiterQuote, jupiterSwapTx } from "../../lib/trade/jupiter";

async function main() {
  if (process.env.LAUNCHLAB_ALLOW_MAINNET !== "1") throw new Error("set LAUNCHLAB_ALLOW_MAINNET=1");
  const [coin, quote] = process.argv.slice(2);
  const connection = serverConnection("mainnet-beta");
  const launcher = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(readFileSync(process.env.LAUNCHER_KEYPAIR_MAINNET!, "utf8")) as number[]));
  process.env.HARVEST_SECRET_KEY = readFileSync(process.env.HARVEST_KEYPAIR_MAINNET!, "utf8");
  process.env.MIN_HARVEST_USD = "0.0001";

  // 1. Sell a slice of the launcher's coins into the Raydium pool (0.25% LP fee accrues to the locked position).
  if (!process.argv.includes("--no-swap")) {
  const accs = await connection.getParsedTokenAccountsByOwner(launcher.publicKey, { mint: new PublicKey(coin) });
  const held = BigInt((accs.value[0]?.account.data as { parsed: { info: { tokenAmount: { amount: string } } } })?.parsed.info.tokenAmount.amount ?? "0");
  const amount = held / 4n;
  console.log("launcher holds", held.toString(), "selling", amount.toString());
  const q = await jupiterQuote({ inputMint: coin, outputMint: quote, amount, slippageBps: 500 });
  console.log("route", q.routePlan.map((r) => r.swapInfo.label), "out", q.outAmount);
  const sig = await signSendConfirmServer(connection, await jupiterSwapTx(q, launcher.publicKey.toBase58()), [launcher]);
  console.log("swap sig", sig);
  }

  // 2. Wait for the position API to show an unclaimed fee.
  const { findLockedPositions, harvestLpFees } = await import("../../lib/jobs/harvest-lp");
  const harvestPub = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(process.env.HARVEST_SECRET_KEY) as number[])).publicKey;
  const positions = await findLockedPositions(connection, harvestPub);
  console.log("positions", positions.map((p) => `${p.state.poolId.slice(0, 8)} unclaimedLp=${p.state.unclaimedLp}`));
  for (let i = 0; i < 12; i++) {
    const res = await fetch(`https://dynamic-ipfs.raydium.io/lock/cpmm/position?id=${positions[0].lockPda}`, { cache: "no-store" });
    const api = (await res.json()) as { positionInfo?: { unclaimedFee?: { lp: number; usdValue: number } } };
    const fee = api.positionInfo?.unclaimedFee;
    console.log(`position API fee: lp=${fee?.lp} usd=${fee?.usdValue}`);
    if (fee && fee.usdValue > 0) break;
    await new Promise((r) => setTimeout(r, 10_000));
  }

  // 3. Harvest with the job code itself.
  const stats = await harvestLpFees();
  console.log(JSON.stringify(stats, null, 1));
}
main().then(() => process.exit(0)).catch((e) => { console.error(e); process.exit(1); });
