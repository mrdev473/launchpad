import { NextRequest } from "next/server";
import { recordPageview, visitorHash } from "@/lib/stats";
import { recordPresence } from "@/lib/presence";

const BOT_UA = /bot|crawl|spider|preview|headless|curl|wget/i;

/** Pageview beacon and presence heartbeat, fired by TrackBeacon. An empty
 *  body is a pageview (per navigation); body "ping" is a heartbeat every 30s
 *  that only marks the visitor live. Always 204: analytics must never
 *  surface an error to the visitor. */
export async function POST(req: NextRequest) {
  const ua = req.headers.get("user-agent") ?? "";
  if (ua && !BOT_UA.test(ua)) {
    const ip =
      req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
    try {
      const isPing = (await req.text()) === "ping";
      const visitor = visitorHash(ip, ua);
      if (!isPing) {
        const country = req.headers.get("x-vercel-ip-country");
        await recordPageview(ip, ua, country);
      }
      await recordPresence(visitor);
    } catch {
      // Best-effort — a lost count is fine.
    }
  }
  return new Response(null, { status: 204 });
}
