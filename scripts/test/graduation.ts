/**
 * Graduation rehearsal on mainnet with real (small) money.
 *
 *   DATABASE_URL=<prod> LAUNCHLAB_ALLOW_MAINNET=1 npx dotenv -e .env.local -- npx tsx scripts/test/graduation.ts [--dry] [--target 5]
 *
 * Creates a USDC-paired coin from the launcher wallet with a tiny graduation
 * target (the SOL config enforces a 24 SOL minimum; USDC's is ~0), registers
 * it like a normal launch, then buys it to the finish line so the migration →
 * Raydium pool → fee-key harvest path runs for real. The launcher's SOL is
 * swapped into USDC through Jupiter first.
 */
import { Keypair, LAMPORTS_PER_SOL, PublicKey } from "@solana/web3.js";
import { LaunchLabProvider } from "../../lib/curve/launchlab";
import { quoteBuy, uiAmount } from "../../lib/curve/math";
import { LAUNCHLAB_PLATFORM_ID } from "../../lib/curve/params";
import { registerCurveToken } from "../../lib/launch/server";
import { findQuote, SOL_MINT } from "../../lib/quotes/list";
import { fetchQuotePricesUsd } from "../../lib/quotes/price";
import { jupiterQuote, jupiterSwapTx } from "../../lib/trade/jupiter";
import { programOf, quoteBalance } from "../../lib/jobs/quote-tokens";
import { serverConnection } from "../../lib/server-rpc";
import { readFileSync } from "fs";
import { signSendConfirmServer } from "../../lib/server/send";

const arg = (n: string) => { const i = process.argv.indexOf(`--${n}`); return i >= 0 ? process.argv[i + 1] : undefined; };
const DRY = process.argv.includes("--dry");

async function main() {
  if (process.env.LAUNCHLAB_ALLOW_MAINNET !== "1") throw new Error("set LAUNCHLAB_ALLOW_MAINNET=1");
  const quote = findQuote("EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v")!; // USDC
  const targetUi = Number(arg("target") ?? 5);
  const target = BigInt(Math.round(targetUi * 10 ** quote.decimals));
  const connection = serverConnection("mainnet-beta");
  const keyFile = process.env.LAUNCHER_KEYPAIR_MAINNET;
  if (!keyFile) throw new Error("LAUNCHER_KEYPAIR_MAINNET not set");
  const launcher: Keypair = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(readFileSync(keyFile, "utf8")) as number[]));
  const provider = new LaunchLabProvider("mainnet-beta", LAUNCHLAB_PLATFORM_ID);
  console.log("launcher", launcher.publicKey.toBase58(), "balance", (await connection.getBalance(launcher.publicKey)) / LAMPORTS_PER_SOL, "SOL | target", targetUi, quote.symbol);
  const quoteArg = { mint: new PublicKey(quote.mint), decimals: quote.decimals, program: programOf(quote) };

  // 0. Fund the launcher with the quote asset (target + fees + a little slack).
  const needUi = targetUi * 1.03 + 0.5;
  const have = Number(await quoteBalance(connection, quote, launcher.publicKey)) / 10 ** quote.decimals;
  console.log("launcher holds", have, quote.symbol, "| needs", needUi.toFixed(2));
  if (have < needUi && !DRY) {
    const prices = await fetchQuotePricesUsd([SOL_MINT]);
    const lamports = BigInt(Math.round(((needUi - have) / prices[SOL_MINT]) * 1.02 * LAMPORTS_PER_SOL));
    const q = await jupiterQuote({ inputMint: SOL_MINT, outputMint: quote.mint, amount: lamports, slippageBps: 100 });
    const swap = await jupiterSwapTx(q, launcher.publicKey.toBase58());
    console.log("swapping", Number(lamports) / LAMPORTS_PER_SOL, "SOL →", Number(q.outAmount) / 10 ** quote.decimals, quote.symbol, "sig", await signSendConfirmServer(connection, swap, [launcher]));
  }

  // 1. Create (no first buy).
  const built = await provider.createPoolTx({
    connection, owner: launcher.publicKey, name: "Graduation Test", symbol: "GRADT", uri: "https://coinfast.fun/icon.svg",
    firstBuyQuote: 0n, slippageBps: 300, totalFundRaising: target, quote: quoteArg,
  });
  const tx = built.transactions[0];
  tx.partialSign(...built.extraSigners[0]);
  const sim = await connection.simulateTransaction(tx);
  console.log("create simulation:", sim.value.err ? JSON.stringify(sim.value.err) + "\n" + (sim.value.logs ?? []).slice(-8).join("\n") : "ok");
  if (sim.value.err) process.exit(1);
  if (DRY) { console.log("dry run — stopping before sending"); return; }
  const createSig = await signSendConfirmServer(connection, tx, [launcher]);
  console.log("created", built.mint.toBase58(), "pool", built.poolId.toBase58(), "sig", createSig);
  await registerCurveToken({
    mint: built.mint, poolId: built.poolId, createSig, creator: launcher.publicKey.toBase58(), onchainCreator: launcher.publicKey.toBase58(),
    name: "Graduation Test", symbol: "GRADT", image: "https://coinfast.fun/icon.svg", description: "Internal rehearsal of the graduation path. Do not buy.",
    quote,
  });
  console.log("registered → https://coinfast.fun/coin/" + built.mint.toBase58());

  // 2. Buy to the finish line in a few chunks.
  for (const amt of [targetUi * 0.6, targetUi * 0.6]) {
    const snap = await provider.readPool(connection, built.poolId);
    if (!snap) throw new Error("pool vanished");
    if (snap.state.status !== 0) { console.log("pool status", snap.state.status, "— curve finished"); break; }
    const q = quoteBuy(snap.state, BigInt(Math.round(amt * 10 ** quote.decimals)), { ...snap.fees, shareFeeRate: 0n }, 300);
    console.log(`buy ${amt.toFixed(3)} ${quote.symbol} → spends ${uiAmount(q.amountIn, quote.decimals)} ${quote.symbol} for ${uiAmount(q.amountOut, 6)} GRADT${q.cappedByRemaining ? " (finishes the curve)" : ""}`);
    const { transaction } = await provider.buyTx({ connection, owner: launcher.publicKey, mint: built.mint, amountIn: q.amountIn, minAmountOut: q.minAmountOut, quote: { mint: quoteArg.mint, program: quoteArg.program } });
    const sig = await signSendConfirmServer(connection, transaction, [launcher]);
    console.log("  sig", sig);
  }
  const after = await provider.readPool(connection, built.poolId);
  console.log("final status", after?.state.status, "(0 live · 1 migrating · 2 graduated) raised", after ? uiAmount(after.state.realB, quote.decimals) : "?", quote.symbol);
  console.log("launcher balance now", (await connection.getBalance(launcher.publicKey)) / LAMPORTS_PER_SOL);
}
main().then(() => process.exit(0)).catch((e) => { console.error(e); process.exit(1); });
