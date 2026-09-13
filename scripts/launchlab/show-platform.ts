/**
 * Decode and print our LaunchLab PlatformConfig.
 *
 *   npm run launchlab:show-platform                 # devnet, admin = devnet keypair
 *   npm run launchlab:show-platform -- --id <pubkey>
 */

import { PublicKey } from "@solana/web3.js";
import { PlatformConfig, getPdaPlatformId } from "@raydium-io/raydium-sdk-v2";
import { describeFees, rateToBps, envSuffix } from "../../lib/launchlab/config";
import { initSdk, loadAdminKeypair, parseArgs, programId } from "./sdk";

export type PlatformInfo = ReturnType<typeof PlatformConfig.decode>;

export function formatPlatform(id: PublicKey, p: PlatformInfo): string {
  const text = (bytes: number[]) =>
    Buffer.from(bytes).toString("utf8").replace(/\0+$/, "");
  const pct = (scale: bigint | { toString(): string }) =>
    `${(Number(scale.toString()) / 10_000).toFixed(2)}%`;
  const fees = {
    platformFeeBps: rateToBps(p.feeRate.toString() as unknown as number),
    creatorFeeBps: rateToBps(p.creatorFeeRate.toString() as unknown as number),
  };
  return [
    `platformId:             ${id.toBase58()}`,
    `name / web / img:       ${text(p.name)} / ${text(p.web)} / ${text(p.img)}`,
    `feeRate:                ${p.feeRate.toString()} (${fees.platformFeeBps} bps)`,
    `creatorFeeRate:         ${p.creatorFeeRate.toString()} (${fees.creatorFeeBps} bps)`,
    `fees per trade:         ${describeFees({
      ...fees,
      totalFeeBps: 25 + fees.platformFeeBps + fees.creatorFeeBps,
      feeRate: Number(p.feeRate.toString()),
      creatorFeeRate: Number(p.creatorFeeRate.toString()),
    })}`,
    `platformClaimFeeWallet: ${p.platformClaimFeeWallet.toBase58()}`,
    `platformLockNftWallet:  ${p.platformLockNftWallet.toBase58()}`,
    `platformVestingWallet:  ${p.platformVestingWallet.toBase58()}`,
    `LP split (plat/creator/burn): ${pct(p.platformScale)} / ${pct(p.creatorScale)} / ${pct(p.burnScale)}`,
    `cpConfigId:             ${p.cpConfigId.toBase58()}`,
    `transferFeeExtensionAuth: ${p.transferFeeExtensionAuth.toBase58()}`,
    `platformCpCreator:      ${p.platformCpCreator.toBase58()}`,
    `epoch:                  ${p.epoch.toString()}`,
  ].join("\n");
}

export async function readPlatform(
  connection: Awaited<ReturnType<typeof initSdk>>["connection"],
  id: PublicKey
): Promise<PlatformInfo | null> {
  const info = await connection.getAccountInfo(id);
  return info ? PlatformConfig.decode(info.data) : null;
}

async function main() {
  const args = parseArgs();
  const admin = loadAdminKeypair(args.network);
  const { connection } = await initSdk(args.network, admin);
  const id = args.values.get("id")
    ? new PublicKey(args.values.get("id")!)
    : getPdaPlatformId(programId(args.network), admin.publicKey).publicKey;
  const p = await readPlatform(connection, id);
  if (!p) {
    console.log(`No PlatformConfig at ${id.toBase58()} on ${args.network}.`);
    console.log(`Create it with: npm run launchlab:create-platform -- --network ${args.network}`);
    process.exit(2);
  }
  console.log(`network: ${args.network}`);
  console.log(formatPlatform(id, p));
  console.log(`\nLAUNCHLAB_PLATFORM_ID_${envSuffix(args.network)}=${id.toBase58()}`);
}

if (process.argv[1] && /show-platform/.test(process.argv[1])) {
  main()
    .then(() => process.exit(0))
    .catch((e) => {
      console.error(e);
      process.exit(1);
    });
}
