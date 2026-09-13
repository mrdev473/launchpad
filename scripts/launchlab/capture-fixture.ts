/**
 * Snapshot a live LaunchLab pool (state + global config + platform config +
 * recent trades + klines) into tests/fixtures/launchlab-pool.json so the
 * curve-math tests run against real mainnet numbers. Read-only.
 *
 *   npm run launchlab:capture-fixture              # newest SOL-quoted pool with activity
 *   npm run launchlab:capture-fixture -- --pool <poolId>
 */

import { writeFileSync } from "fs";
import { Connection, PublicKey } from "@solana/web3.js";
import { NATIVE_MINT } from "@solana/spl-token";
import {
  LaunchpadConfig,
  LaunchpadPool,
  PlatformConfig,
} from "@raydium-io/raydium-sdk-v2";
import { SITE_ORIGIN } from "../../lib/server-rpc";
import { parseArgs, rpcUrl } from "./sdk";

const LIST = "https://launch-mint-v1.raydium.io/get/list";
const TRADES = "https://launch-history-v1.raydium.io/trade";
const KLINE = "https://launch-history-v1.raydium.io/kline";

const bnToStr = (v: unknown): unknown => {
  if (v && typeof v === "object" && "toString" in v && !(v instanceof PublicKey)) {
    if ("toArrayLike" in (v as object)) return (v as { toString(): string }).toString();
  }
  if (v instanceof PublicKey) return v.toBase58();
  if (Array.isArray(v)) return v.map(bnToStr);
  if (v && typeof v === "object") {
    return Object.fromEntries(Object.entries(v as object).map(([k, x]) => [k, bnToStr(x)]));
  }
  return v;
};

async function main() {
  const args = parseArgs();
  const connection = new Connection(rpcUrl("mainnet-beta"), {
    commitment: "confirmed",
    httpHeaders: { Origin: SITE_ORIGIN },
  });

  let poolId = args.values.get("pool");
  let listRow: Record<string, unknown> | undefined;
  if (!poolId) {
    const res = await fetch(
      `${LIST}?platformId=PlatformWhiteList&sort=lastTrade&size=100&mintType=default&includeNsfw=false`
    );
    const rows = ((await res.json()).data?.rows ?? []) as Record<string, unknown>[];
    listRow = rows.find(
      (r) =>
        (r.mintB as { address: string }).address === NATIVE_MINT.toBase58() &&
        !r.migrateAmmId &&
        (r.finishingRate as number) > 0.5 &&
        (r.finishingRate as number) < 95
    );
    if (!listRow) throw new Error("no live SOL-quoted pool found in the list");
    poolId = listRow.poolId as string;
  }

  const poolKey = new PublicKey(poolId);
  const poolAcc = await connection.getAccountInfo(poolKey);
  if (!poolAcc) throw new Error("pool not found");
  const pool = LaunchpadPool.decode(poolAcc.data);
  const [configAcc, platformAcc] = await Promise.all([
    connection.getAccountInfo(pool.configId),
    connection.getAccountInfo(pool.platformId),
  ]);
  if (!configAcc || !platformAcc) throw new Error("config/platform not found");
  const config = LaunchpadConfig.decode(configAcc.data);
  const platform = PlatformConfig.decode(platformAcc.data);
  const slot = await connection.getSlot();

  const trades = (await (await fetch(`${TRADES}?poolId=${poolId}&limit=100`)).json()).data?.rows ?? [];
  const klines = (await (await fetch(`${KLINE}?poolId=${poolId}&interval=1m&limit=50`)).json()).data?.rows ?? [];

  const fixture = {
    capturedAt: new Date().toISOString(),
    slot,
    poolId,
    listRow: listRow
      ? {
          name: listRow.name,
          symbol: listRow.symbol,
          marketCap: listRow.marketCap,
          finishingRate: listRow.finishingRate,
          initPrice: listRow.initPrice,
          endPrice: listRow.endPrice,
          decimals: listRow.decimals,
          supply: listRow.supply,
        }
      : null,
    pool: bnToStr(pool),
    config: bnToStr(config),
    platform: {
      ...(bnToStr(platform) as Record<string, unknown>),
      name: Buffer.from(platform.name).toString("utf8").replace(/\0+$/, ""),
      web: Buffer.from(platform.web).toString("utf8").replace(/\0+$/, ""),
      img: Buffer.from(platform.img).toString("utf8").replace(/\0+$/, ""),
    },
    trades,
    klines,
  };
  const out = "tests/fixtures/launchlab-pool.json";
  writeFileSync(out, JSON.stringify(fixture, null, 2));
  console.log(`wrote ${out}: pool ${poolId} (${listRow?.symbol ?? "?"}), ${trades.length} trades, ${klines.length} klines, progress ${listRow?.finishingRate ?? "?"}%`);
  console.log(`realB=${pool.realB.toString()} totalFundRaisingB=${pool.totalFundRaisingB.toString()} status=${pool.status} platformFee=${platform.feeRate.toString()} creatorFee=${platform.creatorFeeRate.toString()} tradeFee=${config.tradeFeeRate.toString()}`);
}

main()
  .then(() => process.exit(0))
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });
