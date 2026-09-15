import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";
export const maxDuration = 30;

/** 8 MB — plenty for any token logo, small enough to bound abuse. */
const MAX_BYTES = 8 * 1024 * 1024;

/**
 * IPFS is content-addressed, so a dead gateway (cf-ipfs.com shut down; many
 * pump.fun image_uris still point there) can be swapped for a live one.
 */
function candidateUrls(url: URL): string[] {
  const match = /\/ipfs\/(.+)$/.exec(url.pathname);
  if (!match) return [url.href];
  const path = match[1] + url.search;
  // Pinata's gateway answers fastest for pump.fun content; public ipfs.io is the slow fallback.
  return [
    `https://pump.mypinata.cloud/ipfs/${path}`,
    url.href,
    `https://ipfs.io/ipfs/${path}`,
  ].filter((u, i, arr) => arr.indexOf(u) === i);
}

/**
 * CORS proxy for the Copy Coins flow: token images live on arbitrary IPFS
 * gateways, so the browser can't read their bytes directly. Only ever
 * returns image/* content.
 */
export async function GET(req: NextRequest) {
  const raw = req.nextUrl.searchParams.get("url");
  if (!raw) return NextResponse.json({ error: "url required" }, { status: 400 });

  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return NextResponse.json({ error: "invalid url" }, { status: 400 });
  }
  // https only, and no literal-IP or local hosts (SSRF guard).
  if (
    url.protocol !== "https:" ||
    /^[\d.]+$/.test(url.hostname) ||
    url.hostname.includes(":") ||
    url.hostname === "localhost" ||
    url.hostname.endsWith(".local") ||
    url.hostname.endsWith(".internal")
  ) {
    return NextResponse.json({ error: "url not allowed" }, { status: 400 });
  }

  for (const candidate of candidateUrls(url)) {
    try {
      const res = await fetch(candidate, {
        signal: AbortSignal.timeout(10_000),
        headers: { accept: "image/*" },
      });
      if (!res.ok) continue;
      const type = res.headers.get("content-type") ?? "";
      if (!type.startsWith("image/")) continue;
      const length = Number(res.headers.get("content-length") ?? 0);
      if (length > MAX_BYTES) {
        return NextResponse.json({ error: "image too large" }, { status: 413 });
      }
      const buf = await res.arrayBuffer();
      if (buf.byteLength > MAX_BYTES) {
        return NextResponse.json({ error: "image too large" }, { status: 413 });
      }
      return new NextResponse(buf, {
        headers: {
          "Content-Type": type,
          // IPFS content is immutable — cache hard at the CDN.
          "Cache-Control": "public, s-maxage=86400, immutable",
        },
      });
    } catch {
      // Try the next gateway.
    }
  }
  return NextResponse.json({ error: "fetch failed" }, { status: 502 });
}
