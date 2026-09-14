import { NextRequest } from "next/server";
import { getLaunch } from "@/lib/launches";
import { subscribe } from "@/lib/trades/hub";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
/** Streams are held open up to this long; the browser reconnects afterwards. */
export const maxDuration = 300;

/** Server-sent events: trades + pool state for one coin, one chain reader per instance however many viewers. */
export async function GET(req: NextRequest, ctx: { params: Promise<{ mint: string }> }) {
  const { mint } = await ctx.params;
  const launch = await getLaunch(mint);
  if (!launch || launch.kind !== "curve" || !launch.poolId) return new Response("Not a curve token", { status: 404 });

  const encoder = new TextEncoder();
  let unsubscribe: (() => void) | null = null;
  let ping: ReturnType<typeof setInterval> | null = null;
  let closeTimer: ReturnType<typeof setTimeout> | null = null;
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const send = (data: unknown) => {
        try {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(data)}\n\n`));
        } catch {
          /* closed */
        }
      };
      unsubscribe = subscribe(launch, send);
      ping = setInterval(() => send({ type: "ping" }), 15_000);
      // Close a little before the platform limit so the browser reconnects cleanly.
      closeTimer = setTimeout(() => controller.close(), (maxDuration - 10) * 1000);
      req.signal.addEventListener("abort", () => controller.close());
    },
    cancel() {
      unsubscribe?.();
      if (ping) clearInterval(ping);
      if (closeTimer) clearTimeout(closeTimer);
    },
  });
  return new Response(stream, {
    headers: { "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-cache, no-transform", Connection: "keep-alive", "X-Accel-Buffering": "no" },
  });
}
