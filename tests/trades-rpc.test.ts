import { describe, expect, it } from "vitest";
import { decodeTrade, type PoolIdentity } from "../lib/trades/rpc";
import { candlesFromTrades, mergeLiveCandles } from "../lib/token-data";

const AUTH = "WLHv2UAZhyE3TGJDKBCr5Ztzam36kQNBW4ZQ2v3bbRK";
const MINT = "Dx32dkG1ativ6iYP2Z3VzRG5pEqWrZ7RwEna84PAuiur";
const SOL = "So11111111111111111111111111111111111111112";
const USER = "CwSAkkHjJ7m5LhB9KPtfUU1uzjUenyyeaKoWcNP6rNuG";
const LAUNCHER = "Dzy3qxgQVZTiEwfeW1GatWi4yqgniGXV9AJ182NJrT88";
const id: PoolIdentity = { poolId: "pool", mint: MINT, quoteMint: SOL, authority: AUTH, launcher: LAUNCHER, creator: USER };

function tx(signer: string, rows: { i: number; mint: string; owner: string; pre: number | null; post: number | null }[], logs: string[] = ["Program log: Instruction: BuyExactIn"]) {
  const bal = (v: number | null) => ({ uiTokenAmount: { uiAmount: v, amount: "0", decimals: 6 } });
  return {
    blockTime: 1_789_399_571,
    transaction: { message: { accountKeys: [{ pubkey: { toBase58: () => signer } }] } },
    meta: {
      err: null,
      logMessages: logs,
      preTokenBalances: rows.filter((r) => r.pre !== null).map((r) => ({ accountIndex: r.i, mint: r.mint, owner: r.owner, ...bal(r.pre) })),
      postTokenBalances: rows.filter((r) => r.post !== null).map((r) => ({ accountIndex: r.i, mint: r.mint, owner: r.owner, ...bal(r.post) })),
    },
  } as never;
}

describe("decodeTrade", () => {
  it("reads a buy from the vault deltas and adds the fee accounts", () => {
    const t = decodeTrade(tx(USER, [
      { i: 1, mint: SOL, owner: AUTH, pre: 0.09925, post: 0.1985 },
      { i: 2, mint: MINT, owner: USER, pre: 3529237.67, post: 7035335.75 },
      { i: 3, mint: SOL, owner: "fee1", pre: 0.0005, post: 0.001 },
      { i: 4, mint: MINT, owner: AUTH, pre: 996470762.33, post: 992964664.25 },
      { i: 5, mint: SOL, owner: "fee2", pre: 0.00025, post: 0.0005 },
    ]), "sig1", id)!;
    expect(t.side).toBe("buy");
    expect(t.amountB).toBeCloseTo(0.1, 6);
    expect(t.amountA).toBeCloseTo(3506098.08, 1);
    expect(t.owner).toBe(USER);
  });
  it("uses the trader's delta in the creation tx and credits the launcher's buy to the creator", () => {
    const t = decodeTrade(tx(LAUNCHER, [
      { i: 1, mint: SOL, owner: AUTH, pre: null, post: 0.09925 },
      { i: 2, mint: MINT, owner: LAUNCHER, pre: null, post: 3529237.67 },
      { i: 3, mint: SOL, owner: "fee1", pre: null, post: 0.0005 },
      { i: 4, mint: MINT, owner: AUTH, pre: null, post: 996470762.33 },
      { i: 5, mint: SOL, owner: "fee2", pre: null, post: 0.00025 },
    ], ["Program log: Instruction: InitializeV2", "Program log: Instruction: BuyExactIn"]), "sig0", id)!;
    expect(t.side).toBe("buy");
    expect(t.amountA).toBeCloseTo(3529237.67, 1);
    expect(t.amountB).toBeCloseTo(0.1, 6);
    expect(t.owner).toBe(USER);
  });
  it("reads a sell", () => {
    const t = decodeTrade(tx(USER, [
      { i: 1, mint: SOL, owner: AUTH, pre: 0.2, post: 0.15 },
      { i: 2, mint: MINT, owner: USER, pre: 7000000, post: 5000000 },
      { i: 4, mint: MINT, owner: AUTH, pre: 990000000, post: 992000000 },
    ]), "sig2", id)!;
    expect(t.side).toBe("sell");
    expect(t.amountA).toBe(2000000);
    expect(t.amountB).toBeCloseTo(0.05, 6);
  });
  it("does not mistake a Jupiter-routed buy (InitializeAccount3 in logs) for the creation", () => {
    const t = decodeTrade(tx("9LcMhn6nBotBotBotBotBotBotBotBotBotBotBotBot", [
      { i: 1, mint: SOL, owner: AUTH, pre: 0.1985, post: 0.2015 },
      { i: 2, mint: MINT, owner: "9LcMhn6nBotBotBotBotBotBotBotBotBotBotBotBot", pre: null, post: 340895 },
      { i: 4, mint: MINT, owner: AUTH, pre: 992964664.25, post: 992623769.25 },
    ], ["Program log: Instruction: InitializeAccount3", "Program log: Instruction: RouteV2", "Program log: Instruction: BuyExactIn"]), "sig3", id)!;
    expect(t.owner).toBe("9LcMhn6nBotBotBotBotBotBotBotBotBotBotBotBot");
    expect(t.side).toBe("buy");
  });
  it("ignores transactions that do not touch the vaults", () => {
    expect(decodeTrade(tx(USER, [{ i: 1, mint: SOL, owner: USER, pre: 1, post: 2 }]), "x", id)).toBeNull();
  });
});

describe("candles from trades", () => {
  const trades = [
    { txid: "a", owner: USER, blockTime: 100, side: "buy" as const, amountA: 100, amountB: 1 },
    { txid: "b", owner: USER, blockTime: 100, side: "buy" as const, amountA: 50, amountB: 1 },
    { txid: "c", owner: USER, blockTime: 161, side: "sell" as const, amountA: 100, amountB: 1.5 },
  ];
  it("buckets by time and tracks open/high/low/close/volume", () => {
    const c = candlesFromTrades(trades, 60);
    expect(c.map((x) => x.time)).toEqual([60, 120]);
    expect(c[0]).toMatchObject({ open: 0.01, high: 0.02, low: 0.01, close: 0.02, volume: 2 });
    expect(c[1]).toMatchObject({ open: 0.02, close: 0.015, volume: 1.5 });
  });
  it("merges live buckets onto history without touching older candles", () => {
    const base = [{ time: 0, open: 1, high: 1, low: 1, close: 1 }, { time: 60, open: 1, high: 1.2, low: 0.9, close: 1.1 }];
    const live = [{ time: 60, open: 1.1, high: 1.5, low: 1.0, close: 1.4 }, { time: 120, open: 1.4, high: 1.4, low: 1.3, close: 1.3 }];
    const m = mergeLiveCandles(base, live);
    expect(m).toHaveLength(3);
    expect(m[1]).toMatchObject({ high: 1.5, low: 0.9, close: 1.4 });
    expect(m[2]).toMatchObject({ open: 1.4, close: 1.3 });
  });
});
