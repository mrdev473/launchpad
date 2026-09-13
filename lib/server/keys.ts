/**
 * Server-side keypairs. On Vercel the secret key itself is an env var
 * (`<NAME>_SECRET_KEY`, JSON array or base58). Locally a JSON file path
 * (`<NAME>_KEYPAIR_<NET>`, keys/*.json, git-ignored). Never log or return.
 */

import { Keypair } from "@solana/web3.js";
import bs58 from "bs58";
import type { Network } from "@/lib/network";

function parseSecret(raw: string): Uint8Array {
  const trimmed = raw.trim();
  if (trimmed.startsWith("[")) return Uint8Array.from(JSON.parse(trimmed) as number[]);
  return bs58.decode(trimmed);
}

/** Reads a local file without static analysis: the dynamic path would
 *  otherwise make Next trace the entire project into the function bundle.
 *  Only ever used outside Vercel. */
function readLocalFile(file: string): string {
  const req = (0, eval)("require") as (m: string) => { readFileSync: (p: string, e: string) => string };
  return req("fs").readFileSync(file, "utf8");
}

export function loadServerKeypair(name: "LAUNCHER" | "CLAIMER" | "HARVEST", network: Network): Keypair {
  const inline = process.env[`${name}_SECRET_KEY`];
  if (inline) return Keypair.fromSecretKey(parseSecret(inline));
  const suffix = network === "devnet" ? "DEVNET" : "MAINNET";
  const file = process.env[`${name}_KEYPAIR_${suffix}`];
  if (!file || process.env.VERCEL) {
    throw new Error(`${name}_SECRET_KEY is not set`);
  }
  return Keypair.fromSecretKey(parseSecret(readLocalFile(file)));
}
