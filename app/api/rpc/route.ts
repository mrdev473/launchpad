import { NextRequest, NextResponse } from "next/server";
import { SITE_ORIGIN, serverConnection } from "@/lib/server-rpc";

export const runtime = "nodejs";

const NETWORK = process.env.NEXT_PUBLIC_NETWORK === "devnet" ? "devnet" : "mainnet-beta";
const ALLOWED = new Set([
  "getBalance", "getLatestBlockhash", "getSignatureStatuses", "sendTransaction", "simulateTransaction",
  "getAccountInfo", "getMultipleAccounts", "getTokenAccountsByOwner", "getParsedTokenAccountsByOwner",
  "getTokenAccountBalance", "getTokenLargestAccounts", "getMinimumBalanceForRentExemption", "getRecentPrioritizationFees",
  "getBlockHeight", "getSlot", "getFeeForMessage", "getTransaction", "getEpochInfo", "getVersion", "getHealth", "getProgramAccounts",
]);

/**
 * Same-origin Solana RPC proxy for the browser. The upstream key is origin-
 * restricted, so the server forwards with the allowed Origin header — the
 * site keeps working on any domain without touching the key.
 */
export async function POST(req: NextRequest) {
  // Same upstream the server jobs use (whatever env it resolves from).
  const upstream = serverConnection(NETWORK).rpcEndpoint;
  if (!upstream || !/^https?:/.test(upstream)) return NextResponse.json({ error: "RPC not configured" }, { status: 500 });
  const body = await req.text();
  try {
    const parsed = JSON.parse(body) as { method?: string } | { method?: string }[];
    const methods = Array.isArray(parsed) ? parsed.map((p) => p.method) : [parsed.method];
    if (methods.some((m) => !m || !ALLOWED.has(m))) return NextResponse.json({ error: "Method not allowed" }, { status: 403 });
  } catch {
    return NextResponse.json({ error: "Bad JSON" }, { status: 400 });
  }
  const res = await fetch(upstream, { method: "POST", headers: { "Content-Type": "application/json", Origin: SITE_ORIGIN }, body, cache: "no-store" });
  return new NextResponse(await res.text(), { status: res.status, headers: { "Content-Type": "application/json" } });
}
