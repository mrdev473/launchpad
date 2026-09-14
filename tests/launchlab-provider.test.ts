/**
 * Read-only mainnet checks for the LaunchLab provider: real pool state, and
 * real buy / sell / launch transactions built for a funded wallet and
 * SIMULATED (never signed, never sent). Skipped when no RPC is configured.
 */
import { describe, expect, it } from "vitest";
import { Connection, Keypair, PublicKey } from "@solana/web3.js";
import { TOKEN_2022_PROGRAM_ID, TOKEN_PROGRAM_ID } from "@solana/spl-token";
import fixture from "./fixtures/launchlab-pool.json";
import { LaunchLabProvider } from "../lib/curve/launchlab";
import { quoteBuy, quoteSell, spotPrice } from "../lib/curve/math";

const RPC = process.env.RPC_MAINNET_SERVER;
const PLATFORM = process.env.LAUNCHLAB_PLATFORM_ID_MAINNET;
const TREASURY = process.env.TREASURY_WALLET_MAINNET;
const describeIf = RPC && PLATFORM && TREASURY ? describe : describe.skip;

describeIf("LaunchLab provider (mainnet, read-only + simulate)", () => {
  const connection = new Connection(RPC!, {
    commitment: "confirmed",
    httpHeaders: { Origin: "https://www.coinblast.fun" },
  });
  const provider = new LaunchLabProvider("mainnet-beta", PLATFORM!);
  const poolId = new PublicKey((fixture as { poolId: string }).poolId);
  const treasury = new PublicKey(TREASURY!);

  it("derives the pool id from the mint and reads a live pool", async () => {
    const snap = await provider.readPool(connection, poolId);
    expect(snap).not.toBeNull();
    expect(provider.poolIdForMint(new PublicKey(snap!.mint)).toBase58()).toBe(poolId.toBase58());
    expect(snap!.quoteMint).toBe("So11111111111111111111111111111111111111112");
    expect(snap!.state.status).toBe(0);
    expect(spotPrice(snap!.state)).toBeGreaterThan(0);
    expect(snap!.fees.protocolFeeRate).toBe(2500n);
  });

  it("returns null for a non-pool account", async () => {
    expect(await provider.readPool(connection, treasury)).toBeNull();
  });

  it("builds a buy that simulates successfully for a funded wallet", async () => {
    const snap = (await provider.readPool(connection, poolId))!;
    const amountIn = 10_000_000n; // 0.01 SOL
    const q = quoteBuy(snap.state, amountIn, snap.fees, 500);
    const { transaction } = await provider.buyTx({
      connection,
      owner: treasury,
      mint: new PublicKey(snap.mint),
      amountIn,
      minAmountOut: q.minAmountOut,
      pool: snap,
    });
    const sim = await connection.simulateTransaction(transaction, {
      sigVerify: false,
      replaceRecentBlockhash: true,
    });
    expect(sim.value.err, sim.value.logs?.join("\n")).toBeNull();
  }, 60_000);

  it("builds a sell for a current holder that simulates successfully", async () => {
    const snap = (await provider.readPool(connection, poolId))!;
    const mint = new PublicKey(snap.mint);
    // Largest token accounts of the mint; skip the curve's own vault.
    const largest = await connection.getTokenLargestAccounts(mint);
    let owner: PublicKey | null = null;
    let balance = 0n;
    for (const acc of largest.value) {
      if (acc.address.toBase58() === snap.vaultA) continue;
      const info = await connection.getParsedAccountInfo(acc.address);
      const parsed = (info.value?.data as { parsed?: { info?: { owner?: string } } })?.parsed?.info;
      if (parsed?.owner) {
        owner = new PublicKey(parsed.owner);
        balance = BigInt(acc.amount);
        break;
      }
    }
    expect(owner, "no holder found").not.toBeNull();
    const amountIn = balance < 100_000_000n ? balance : 100_000_000n; // ≤ 100 tokens
    const q = quoteSell(snap.state, amountIn, snap.fees, 500);
    const { transaction } = await provider.sellTx({
      connection,
      owner: owner!,
      mint,
      amountIn,
      minAmountOut: q.minAmountOut,
    });
    const sim = await connection.simulateTransaction(transaction, {
      sigVerify: false,
      replaceRecentBlockhash: true,
    });
    expect(sim.value.err, sim.value.logs?.join("\n")).toBeNull();
  }, 60_000);

  it("builds a launch (create + first buy) under our platform that simulates successfully", async () => {
    const { transactions, extraSigners, mint, poolId: newPool } = await provider.createPoolTx({
      connection,
      owner: treasury,
      name: "CB TEST (simulation only)",
      symbol: "CBTEST",
      uri: "https://coinblast.fun/icon.svg",
      firstBuyQuote: 10_000_000n,
      slippageBps: 500,
    });
    expect(transactions.length).toBeGreaterThanOrEqual(1);
    expect(extraSigners[0][0]).toBeInstanceOf(Keypair);
    expect(provider.poolIdForMint(mint).toBase58()).toBe(newPool.toBase58());
    // Legacy tx with fee payer + blockhash set (Phantom multi-signer rule);
    // simulate with the mint keypair's partial signature present.
    const tx = transactions[0];
    expect(tx.feePayer?.toBase58()).toBe(treasury.toBase58());
    expect(tx.recentBlockhash).toBeTruthy();
    tx.partialSign(...extraSigners[0]);
    expect(tx.serialize({ requireAllSignatures: false }).length).toBeLessThan(1232);
    const sim = await connection.simulateTransaction(tx);
    expect(sim.value.err, sim.value.logs?.join("\n")).toBeNull();
    const logs = sim.value.logs?.join("\n") ?? "";
    expect(logs).toContain("LanMV9sAd7wArD4vJFi2qDdfnVhFxYSUg6eADduJ3uj");
  }, 90_000);

  it.each([
    ["USDC", "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", 6, TOKEN_PROGRAM_ID, 20_000_000_000n],
    ["AAPLx (Token-2022)", "XsbEhLAtcf6HdfpFZ5xEMdqW8nfAvcsP5bdudRLJzJp", 8, TOKEN_2022_PROGRAM_ID, 5_000_000_000n],
    ["BONK", "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263", 5, TOKEN_PROGRAM_ID, 1_000_000_000_000_000n],
  ])("builds a launch paired with %s (no first buy) that simulates successfully", async (_label, quoteMint, decimals, program, target) => {
    const quote = { mint: new PublicKey(quoteMint), decimals, program };
    const { transactions, extraSigners, mint, poolId: newPool } = await provider.createPoolTx({
      connection,
      owner: treasury,
      name: "CB TEST (simulation only)",
      symbol: "CBTEST",
      uri: "https://coinfast.fun/icon.svg",
      firstBuyQuote: 0n,
      slippageBps: 500,
      quote,
      totalFundRaising: target,
    });
    expect(provider.poolIdForMint(mint, quote.mint).toBase58()).toBe(newPool.toBase58());
    const tx = transactions[0];
    tx.partialSign(...extraSigners[0]);
    const sim = await connection.simulateTransaction(tx);
    expect(sim.value.err, sim.value.logs?.join("\n")).toBeNull();
  }, 90_000);
});
