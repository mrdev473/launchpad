/**
 * Bring the on-chain PlatformConfig in line with the env config (fees, LP
 * split, branding, wallets, cpConfigId) using LaunchLab's `updateAll`.
 *
 *   npm run launchlab:update-platform -- --dry    # show the diff only
 *   npm run launchlab:update-platform             # apply
 *
 * Program rule: a PlatformConfig can be updated at most once per Solana
 * epoch (its stored epoch must be older than the current one). Changing
 * feeRate/creatorFeeRate affects every existing pool of the platform.
 */

import { PublicKey } from "@solana/web3.js";
import BN from "bn.js";
import { TxVersion, getPdaPlatformId } from "@raydium-io/raydium-sdk-v2";
import {
  describeFees,
  envSuffix,
  platformConfigFromEnv,
} from "../../lib/launchlab/config";
import {
  initSdk,
  loadAdminKeypair,
  parseArgs,
  programId,
  resolveCpConfigId,
  signSendConfirm,
  simulateOrThrow,
} from "./sdk";
import { formatPlatform, readPlatform, type PlatformInfo } from "./show-platform";

interface Desired {
  platformClaimFeeWallet: PublicKey;
  platformLockNftWallet: PublicKey;
  platformVestingWallet: PublicKey;
  cpConfigId: PublicKey;
  migrateCpLockNftScale: { platformScale: BN; creatorScale: BN; burnScale: BN };
  feeRate: BN;
  name: string;
  web: string;
  img: string;
  transferFeeExtensionAuth: PublicKey;
  creatorFeeRate: BN;
  platformVestingScale: BN;
}

const text = (bytes: number[]) => Buffer.from(bytes).toString("utf8").replace(/\0+$/, "");

/** Field-by-field diff, on-chain vs desired, as printable lines. */
export function diffPlatform(onChain: PlatformInfo, d: Desired): string[] {
  const out: string[] = [];
  const cmp = (label: string, a: string, b: string) => {
    if (a !== b) out.push(`${label}: ${a} → ${b}`);
  };
  cmp("feeRate", onChain.feeRate.toString(), d.feeRate.toString());
  cmp("creatorFeeRate", onChain.creatorFeeRate.toString(), d.creatorFeeRate.toString());
  cmp("platformScale", onChain.platformScale.toString(), d.migrateCpLockNftScale.platformScale.toString());
  cmp("creatorScale", onChain.creatorScale.toString(), d.migrateCpLockNftScale.creatorScale.toString());
  cmp("burnScale", onChain.burnScale.toString(), d.migrateCpLockNftScale.burnScale.toString());
  cmp("name", text(onChain.name), d.name);
  cmp("web", text(onChain.web), d.web);
  cmp("img", text(onChain.img), d.img);
  cmp("platformClaimFeeWallet", onChain.platformClaimFeeWallet.toBase58(), d.platformClaimFeeWallet.toBase58());
  cmp("platformLockNftWallet", onChain.platformLockNftWallet.toBase58(), d.platformLockNftWallet.toBase58());
  cmp("platformVestingWallet", onChain.platformVestingWallet.toBase58(), d.platformVestingWallet.toBase58());
  cmp("cpConfigId", onChain.cpConfigId.toBase58(), d.cpConfigId.toBase58());
  cmp("transferFeeExtensionAuth", onChain.transferFeeExtensionAuth.toBase58(), d.transferFeeExtensionAuth.toBase58());
  cmp("platformVestingScale", onChain.platformVestingScale.toString(), d.platformVestingScale.toString());
  return out;
}

async function main() {
  const args = parseArgs();
  const cfg = platformConfigFromEnv(args.network);
  const suffix = envSuffix(args.network);
  const admin = loadAdminKeypair(args.network);
  const { raydium, connection } = await initSdk(args.network, admin);
  const program = programId(args.network);
  const platformId = getPdaPlatformId(program, admin.publicKey).publicKey;
  const onChain = await readPlatform(connection, platformId);
  if (!onChain) throw new Error(`no PlatformConfig at ${platformId.toBase58()} — run create-platform first`);

  const env = (k: string, fallback: PublicKey) =>
    process.env[k] ? new PublicKey(process.env[k]!) : fallback;
  const desired: Desired = {
    platformClaimFeeWallet: env(`LAUNCHLAB_CLAIM_FEE_WALLET_${suffix}`, onChain.platformClaimFeeWallet),
    platformLockNftWallet: env(`LAUNCHLAB_LOCK_NFT_WALLET_${suffix}`, onChain.platformLockNftWallet),
    // The program rejects updateAll with a default vesting wallet.
    platformVestingWallet: env(
      `LAUNCHLAB_VESTING_WALLET_${suffix}`,
      onChain.platformVestingWallet.equals(PublicKey.default)
        ? admin.publicKey
        : onChain.platformVestingWallet
    ),
    cpConfigId: process.env[`LAUNCHLAB_CP_CONFIG_ID_${suffix}`]
      ? await resolveCpConfigId(raydium, args.network)
      : onChain.cpConfigId,
    migrateCpLockNftScale: {
      platformScale: new BN(cfg.lp.platformScale),
      creatorScale: new BN(cfg.lp.creatorScale),
      burnScale: new BN(cfg.lp.burnScale),
    },
    feeRate: new BN(cfg.fees.feeRate),
    name: cfg.branding.name,
    web: cfg.branding.web,
    img: cfg.branding.img,
    transferFeeExtensionAuth: onChain.transferFeeExtensionAuth,
    creatorFeeRate: new BN(cfg.fees.creatorFeeRate),
    platformVestingScale: new BN(onChain.platformVestingScale.toString()),
  };

  console.log(`network: ${args.network}\n${formatPlatform(platformId, onChain)}\n`);
  const changes = diffPlatform(onChain, desired);
  if (changes.length === 0) {
    console.log("On-chain config already matches env. Nothing to do.");
    return;
  }
  console.log(`Changes (${changes.length}):\n  ${changes.join("\n  ")}`);
  console.log(`\nfees after update: ${describeFees(cfg.fees)}`);

  const epochInfo = await connection.getEpochInfo();
  if (BigInt(onChain.epoch.toString()) >= BigInt(epochInfo.epoch)) {
    console.log(
      `\n⚠ PlatformConfig was already updated in epoch ${onChain.epoch.toString()}; current epoch is ${epochInfo.epoch}. The program allows one update per epoch — retry next epoch.`
    );
    if (!args.flags.has("dry")) process.exit(3);
  }

  const { transaction } = await raydium.launchpad.updatePlatformConfig({
    programId: program,
    platformAdmin: admin.publicKey,
    platformId,
    updateInfo: { type: "updateAll", value: desired },
    txVersion: TxVersion.V0,
  });
  console.log(`simulation ok (${await simulateOrThrow(connection, transaction)} CU)`);
  if (args.flags.has("dry")) {
    console.log("--dry: not sending");
    return;
  }
  const txId = await signSendConfirm(connection, transaction, admin);
  console.log(`\n✅ updated in ${txId}\n`);
  const after = await readPlatform(connection, platformId);
  if (after) console.log(formatPlatform(platformId, after));
}

if (process.argv[1] && /update-platform/.test(process.argv[1])) {
  main()
    .then(() => process.exit(0))
    .catch((e) => {
      console.error(e);
      process.exit(1);
    });
}
