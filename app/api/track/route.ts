import { NextRequest } from "next/server";
import { recordFunnelEvent, recordPageview, visitorHash } from "@/lib/stats";
import { recordPresence } from "@/lib/presence";
import { isFunnelEvent } from "@/lib/funnel";

const BOT_UA = /bot|crawl|spider|preview|headless|curl|wget/i;

/**
 * Pageview beacon, funnel events, and presence heartbeat, fired by TrackBeacon
 * and trackFunnel.
 *  - "" (empty body): pageview + presence
 *  - "ping": 30s presence heartbeat only
 *  - "event:<FunnelEvent>": funnel conversion step count
 * Always returns 204: analytics must never surface an error to the visitor.
 */
export async function POST(req: NextRequest) {
  const ua = req.headers.get("user-agent") ?? "";
  if (ua && !BOT_UA.test(ua)) {
    const ip =
      req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
    try {
      const body = (await req.text()).trim();
      if (body.startsWith("event:")) {
        const name = body.slice(6);
        if (isFunnelEvent(name)) {
          await recordFunnelEvent(name);
        }
      } else {
        const visitor = visitorHash(ip, ua);
        if (body !== "ping") {
          const country = req.headers.get("x-vercel-ip-country");
          await recordPageview(ip, ua, country);
        }
        await recordPresence(visitor);
      }
    } catch {
      // Best-effort — a lost count is fine.
    }
  }
  return new Response(null, { status: 204 });
}
