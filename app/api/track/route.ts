import { NextRequest } from "next/server";
import { recordPageview } from "@/lib/stats";

const BOT_UA = /bot|crawl|spider|preview|headless|curl|wget/i;

/** Pageview beacon — fired by TrackBeacon on every client-side navigation.
 *  Always 204: analytics must never surface an error to the visitor. */
export async function POST(req: NextRequest) {
  const ua = req.headers.get("user-agent") ?? "";
  if (ua && !BOT_UA.test(ua)) {
    const ip =
      req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
    try {
      await recordPageview(ip, ua);
    } catch {
      // Best-effort — a lost count is fine.
    }
  }
  return new Response(null, { status: 204 });
}
