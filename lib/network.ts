import { clusterApiUrl } from "@solana/web3.js";

export type Network = "devnet" | "mainnet-beta";

export function rpcEndpoint(network: Network): string {
  if (network === "mainnet-beta") {
    return process.env.NEXT_PUBLIC_RPC_MAINNET ?? clusterApiUrl("mainnet-beta");
  }
  return process.env.NEXT_PUBLIC_RPC_DEVNET ?? clusterApiUrl("devnet");
}

export function explorerUrl(path: string, network: Network): string {
  const cluster = network === "mainnet-beta" ? "" : "?cluster=devnet";
  return `https://solscan.io/${path}${cluster}`;
}
