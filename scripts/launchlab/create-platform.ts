/**
 * Create CoinBlast's LaunchLab PlatformConfig (once per network, ~0.01 SOL rent).
 *
 *   npm run launchlab:create-platform                      # devnet
 *   npm run launchlab:create-platform -- --dry             # build + simulate only
 *
 * Reads the fee/LP/branding config from env (lib/launchlab/config.ts) and the
 * wallets from LAUNCHLAB_CLAIM_FEE_WALLET_<NET> / LAUNCHLAB_LOCK_NFT_WALLET_<NET>
 * (devnet falls back to the admin key with a warning). Prints the platformId
 * to put in LAUNCHLAB_PLATFORM_ID_<NET>.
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
  short,
  signSendConfirm,
  simulateOrThrow,
} from "./sdk";
import { formatPlatform, readPlatform } from "./show-platform";

function walletFromEnv(key: string, fallback: PublicKey, network: string): PublicKey {
  const v = process.env[key];
  if (v) return new PublicKey(v);
  if (network !== "devnet") throw new Error(`${key} is required on ${network}`);
  console.warn(`⚠ ${key} not set — devnet fallback to the admin key ${short(fallback)}`);
  return fallback;
}

async function main() {
  const args = parseArgs();
  const cfg = platformConfigFromEnv(args.network);
  const suffix = envSuffix(args.network);
  const admin = loadAdminKeypair(args.network);
  const { raydium, connection } = await initSdk(args.network, admin);
  const program = programId(args.network);

  const platformId = getPdaPlatformId(program, admin.publicKey).publicKey;
  const existing = await readPlatform(connection, platformId);
  if (existing) {
    console.log(`PlatformConfig already exists for admin ${short(admin.publicKey)}:\n`);
    console.log(formatPlatform(platformId, existing));
    console.log(`\nUse npm run launchlab:update-platform to change it.`);
    return;
  }

  const claimFeeWallet = walletFromEnv(
    `LAUNCHLAB_CLAIM_FEE_WALLET_${suffix}`, admin.publicKey, args.network);
  const lockNftWallet = walletFromEnv(
    `LAUNCHLAB_LOCK_NFT_WALLET_${suffix}`, admin.publicKey, args.network);
  // updateAll later rejects a default vesting wallet (RequireKeysNeqViolated),
  // so set a real one from the start even though we do not vest anything.
  const vestingWallet = walletFromEnv(
    `LAUNCHLAB_VESTING_WALLET_${suffix}`, admin.publicKey, args.network);
  const cpConfigId = await resolveCpConfigId(raydium, args.network);

  console.log(`network:        ${args.network}`);
  console.log(`program:        ${program.toBase58()}`);
  console.log(`admin:          ${admin.publicKey.toBase58()}`);
  console.log(`platformId:     ${platformId.toBase58()} (PDA, not yet created)`);
  console.log(`fees:           ${describeFees(cfg.fees)}`);
  console.log(`LP split:       platform ${cfg.lp.platformScale} / creator ${cfg.lp.creatorScale} / burn ${cfg.lp.burnScale}`);
  console.log(`claim wallet:   ${claimFeeWallet.toBase58()}`);
  console.log(`NFT wallet:     ${lockNftWallet.toBase58()}`);
  console.log(`vesting wallet: ${vestingWallet.toBase58()}`);
  console.log(`cpConfigId:     ${cpConfigId.toBase58()}`);
  console.log(`branding:       ${cfg.branding.name} ${cfg.branding.web} ${cfg.branding.img}`);

  const balance = await connection.getBalance(admin.publicKey);
  if (balance < 0.02e9) {
    throw new Error(
      `admin ${admin.publicKey.toBase58()} has ${balance / 1e9} SOL; needs ~0.02 SOL for rent + fees`
    );
  }

  const { transaction, extInfo } = await raydium.launchpad.createPlatformConfig({
    programId: program,
    platformAdmin: admin.publicKey,
    platformClaimFeeWallet: claimFeeWallet,
    platformLockNftWallet: lockNftWallet,
    platformVestingWallet: vestingWallet,
    cpConfigId,
    transferFeeExtensionAuth: admin.publicKey,
    creatorFeeRate: new BN(cfg.fees.creatorFeeRate),
    feeRate: new BN(cfg.fees.feeRate),
    migrateCpLockNftScale: {
      platformScale: new BN(cfg.lp.platformScale),
      creatorScale: new BN(cfg.lp.creatorScale),
      burnScale: new BN(cfg.lp.burnScale),
    },
    name: cfg.branding.name,
    web: cfg.branding.web,
    img: cfg.branding.img,
    txVersion: TxVersion.V0,
  });
  if (!extInfo.platformId.equals(platformId)) {
    throw new Error("SDK platformId differs from the derived PDA — refusing to send");
  }

  console.log(`simulation ok (${await simulateOrThrow(connection, transaction)} CU)`);
  if (args.flags.has("dry")) {
    console.log("--dry: not sending");
    return;
  }

  const txId = await signSendConfirm(connection, transaction, admin);
  console.log(`\n✅ created in ${txId}`);
  const created = await readPlatform(connection, platformId);
  if (!created) throw new Error("account not found after confirmation");
  console.log(formatPlatform(platformId, created));
  console.log(`\nAdd to .env.local:\nLAUNCHLAB_PLATFORM_ID_${suffix}=${platformId.toBase58()}`);
}

main()
  .then(() => process.exit(0))
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });
