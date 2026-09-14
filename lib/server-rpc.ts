import { Connection } from "@solana/web3.js";
import { rpcEndpoint, type Network } from "@/lib/network";

/**
 * RPC connection for server-side (route handler) use.
 *
 * The Helius API key in NEXT_PUBLIC_RPC_MAINNET ships in the browser bundle,
 * so it is origin-restricted to the site domain — correct for a public key,
 * but Helius then 403s any request without a browser Origin header, which is
 * every call made from a Vercel function. Sending the site origin explicitly
 * makes server calls pass the same allowlist. (Set RPC_MAINNET_SERVER /
 * RPC_DEVNET_SERVER to dedicated unrestricted keys to bypass this instead.)
 */
/** Sent as the Origin header to the origin-restricted Helius key. Stays on
 *  the old host until coinfast.fun is added to the key's allowed origins;
 *  override with HELIUS_ORIGIN once that is done. */
export const SITE_ORIGIN = process.env.HELIUS_ORIGIN || "https://www.coinblast.fun";

export function serverConnection(network: Network): Connection {
  const serverUrl =
    network === "mainnet-beta"
      ? process.env.RPC_MAINNET_SERVER
      : process.env.RPC_DEVNET_SERVER;
  return new Connection(serverUrl || rpcEndpoint(network), {
    commitment: "confirmed",
    httpHeaders: { Origin: SITE_ORIGIN },
  });
}
