import { describe, expect, it } from "vitest";
import {
  creditsToRows,
  launchToRow,
  reportToRow,
} from "../scripts/migrate-blob-to-postgres";

describe("blob → postgres transforms", () => {
  it("maps a legacy launch, defaulting optional fields to null", () => {
    const row = launchToRow({
      mint: "M",
      creator: "C",
      name: "Coin",
      symbol: "COIN",
      image: "https://x/y.png",
      network: "mainnet-beta",
      createdAt: 1_700_000_000_000,
    });
    expect(row).toMatchObject({
      mint: "M",
      kind: "mint",
      network: "mainnet-beta",
      description: null,
      supply: null,
      decimals: null,
    });
    expect(row.createdAt.getTime()).toBe(1_700_000_000_000);
  });

  it("normalises unknown networks and report values", () => {
    expect(
      launchToRow({
        mint: "M",
        creator: "C",
        name: "n",
        symbol: "s",
        image: "i",
        network: "weird" as never,
        createdAt: 0,
      }).network
    ).toBe("mainnet-beta");
    expect(
      reportToRow({
        id: "1",
        category: "nonsense" as never,
        message: "m",
        createdAt: 5,
        status: "later" as never,
      })
    ).toMatchObject({ category: "bug", status: "open" });
  });

  it("splits the credits document into balances and deposit signatures", () => {
    const { balances, deposits } = creditsToRows({
      A: { credits: 3, deposits: ["s1", "s2"] },
      B: { credits: -1, deposits: [] },
    });
    expect(balances).toEqual([
      { wallet: "A", credits: 3 },
      { wallet: "B", credits: 0 },
    ]);
    expect(deposits).toEqual([
      { signature: "s1", wallet: "A" },
      { signature: "s2", wallet: "A" },
    ]);
  });
});
