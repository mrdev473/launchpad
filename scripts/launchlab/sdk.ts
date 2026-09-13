/**
 * Shared bootstrap for the LaunchLab admin scripts: network guard, admin
 * keypair, RPC connection and a Raydium SDK instance owned by that keypair.
 *
 * Mainnet runs require the explicit latch LAUNCHLAB_ALLOW_MAINNET=1 in the
 * environment, so a stray `--network mainnet-beta` can never spend real SOL.
 */

import { readFileSync } from "fs";
import path from "path";
import {
  Connection,
  Keypair,
  PublicKey,
  Transaction,
  VersionedTransaction,
  clusterApiUrl,
} from "@solana/web3.js";
import type { Network } from "../../lib/network";
import { LAUNCHLAB_PROGRAM_ID } from "../../lib/launchlab/config";
import { SITE_ORIGIN } from "../../lib/server-rpc";

export interface ScriptArgs {
  network: Network;
  flags: Set<string>;
  values: Map<string, string>;
}

export function parseArgs(argv = process.argv.slice(2)): ScriptArgs {
  const flags = new Set<string>();
  const values = new Map<string, string>();
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith("--")) continue;
    const [key, inline] = a.slice(2).split("=", 2);
    if (inline !== undefined) values.set(key, inline);
    else if (argv[i + 1] && !argv[i + 1].startsWith("--")) values.set(key, argv[++i]);
    else flags.add(key);
  }
  const net = values.get("network") ?? "devnet";
  if (net !== "devnet" && net !== "mainnet-beta") {
    throw new Error(`--network must be devnet or mainnet-beta, got ${net}`);
  }
  return { network: net, flags, values };
}

export function guardNetwork(network: Network): void {
  if (network === "mainnet-beta" && process.env.LAUNCHLAB_ALLOW_MAINNET !== "1") {
    throw new Error(
      "mainnet run refused: set LAUNCHLAB_ALLOW_MAINNET=1 to confirm you mean real SOL"
    );
  }
}

export function rpcUrl(network: Network): string {
  if (network === "devnet") {
    return (
      process.env.RPC_DEVNET_SERVER ||
      process.env.NEXT_PUBLIC_RPC_DEVNET ||
      clusterApiUrl("devnet")
    );
  }
  return process.env.RPC_MAINNET_SERVER || clusterApiUrl("mainnet-beta");
}

/** The platform admin keypair: one wallet can own exactly one PlatformConfig. */
export function loadAdminKeypair(network: Network): Keypair {
  const envKey =
    network === "devnet"
      ? "LAUNCHLAB_ADMIN_KEYPAIR_DEVNET"
      : "LAUNCHLAB_ADMIN_KEYPAIR_MAINNET";
  const file =
    process.env[envKey] ||
    (network === "devnet"
      ? path.join(process.cwd(), "scripts", ".devnet-test-keypair.json")
      : "");
  if (!file) throw new Error(`${envKey} is not set`);
  const secret = JSON.parse(readFileSync(file, "utf8")) as number[];
  return Keypair.fromSecretKey(Uint8Array.from(secret));
}

export function programId(network: Network): PublicKey {
  return new PublicKey(LAUNCHLAB_PROGRAM_ID[network]);
}

export async function initSdk(network: Network, owner: Keypair) {
  guardNetwork(network);
  const { Raydium, DEV_API_URLS } = await import("@raydium-io/raydium-sdk-v2");
  // Helius keys are origin-restricted to the site; see lib/server-rpc.ts.
  const connection = new Connection(rpcUrl(network), {
    commitment: "confirmed",
    httpHeaders: { Origin: SITE_ORIGIN },
  });
  const raydium = await Raydium.load({
    connection,
    owner,
    cluster: network === "devnet" ? "devnet" : "mainnet",
    disableFeatureCheck: true,
    disableLoadToken: true,
    blockhashCommitment: "confirmed",
    ...(network === "devnet"
      ? {
          urlConfigs: {
            ...DEV_API_URLS,
            BASE_HOST: "https://api-v3-devnet.raydium.io",
            OWNER_BASE_HOST: "https://owner-v1-devnet.raydium.io",
            SWAP_HOST: "https://transaction-v1-devnet.raydium.io",
          },
        }
      : {}),
  });
  return { raydium, connection };
}

/**
 * The CPMM fee tier the graduated pool will use. Env override first
 * (LAUNCHLAB_CP_CONFIG_ID_<NET>), else Raydium's API, index 0 (0.25% tier).
 * On devnet the API's ids are recomputed as PDAs against the devnet program
 * (same workaround the old lib/pool.ts used).
 */
export async function resolveCpConfigId(
  raydium: Awaited<ReturnType<typeof initSdk>>["raydium"],
  network: Network
): Promise<PublicKey> {
  const override =
    process.env[`LAUNCHLAB_CP_CONFIG_ID_${network === "devnet" ? "DEVNET" : "MAINNET"}`];
  if (override) return new PublicKey(override);
  const { DEVNET_PROGRAM_ID, CREATE_CPMM_POOL_PROGRAM, getCpmmPdaAmmConfigId } =
    await import("@raydium-io/raydium-sdk-v2");
  const cpmmProgram =
    network === "devnet"
      ? DEVNET_PROGRAM_ID.CREATE_CPMM_POOL_PROGRAM
      : CREATE_CPMM_POOL_PROGRAM;
  const configs = await raydium.api.getCpmmConfigs();
  const tier = configs.find((c) => c.index === 0) ?? configs[0];
  if (!tier) throw new Error("no CPMM fee configs returned by the Raydium API");
  return getCpmmPdaAmmConfigId(cpmmProgram, tier.index).publicKey;
}

/** Simulate either transaction kind; throws with the program logs on failure. */
export async function simulateOrThrow(
  connection: Connection,
  tx: Transaction | VersionedTransaction
): Promise<number> {
  const sim =
    tx instanceof VersionedTransaction
      ? await connection.simulateTransaction(tx, { sigVerify: false })
      : await connection.simulateTransaction(tx);
  if (sim.value.err) {
    console.error(sim.value.logs?.join("\n"));
    throw new Error(`simulation failed: ${JSON.stringify(sim.value.err)}`);
  }
  return sim.value.unitsConsumed ?? 0;
}

/**
 * Sign with the admin key, send, and confirm by polling signature status.
 * The SDK's execute() confirms over a websocket, which origin-restricted RPC
 * keys reject (401), so scripts use this instead.
 */
export async function signSendConfirm(
  connection: Connection,
  tx: Transaction | VersionedTransaction,
  signer: Keypair
): Promise<string> {
  let raw: Buffer | Uint8Array;
  if (tx instanceof VersionedTransaction) {
    tx.sign([signer]);
    raw = tx.serialize();
  } else {
    // partialSign keeps signatures already present (e.g. a new mint keypair);
    // legacy sign() would wipe them.
    tx.partialSign(signer);
    raw = tx.serialize();
  }
  const sig = await connection.sendRawTransaction(raw, { skipPreflight: false, maxRetries: 3 });
  const started = Date.now();
  while (Date.now() - started < 90_000) {
    const { value } = await connection.getSignatureStatuses([sig]);
    const st = value[0];
    if (st?.err) throw new Error(`transaction ${sig} failed: ${JSON.stringify(st.err)}`);
    if (st && (st.confirmationStatus === "confirmed" || st.confirmationStatus === "finalized")) {
      return sig;
    }
    await new Promise((r) => setTimeout(r, 2000));
  }
  throw new Error(`transaction ${sig} not confirmed after 90s — check the explorer before retrying`);
}

export function short(k: PublicKey | string): string {
  const s = typeof k === "string" ? k : k.toBase58();
  return `${s.slice(0, 4)}…${s.slice(-4)}`;
}
