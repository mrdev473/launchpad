import { NextResponse } from "next/server";
import { getCurrentMeta, type MetaResponse } from "@/lib/meta";

export const runtime = "nodejs";
// Cold compute is 4 pump.fun fetches + one LLM call.
export const maxDuration = 60;

export async function GET() {
  try {
    const data = await getCurrentMeta();
    return NextResponse.json(data, {
      headers: {
        "Cache-Control": "public, s-maxage=300, stale-while-revalidate=600",
      },
    });
  } catch (err) {
    // Graceful degradation: the homepage hides the section on an empty
    // payload. Short CDN cache so retries don't hammer the function.
    console.error("current-meta failed:", err);
    return NextResponse.json(
      { metas: [], generatedAt: 0 } satisfies MetaResponse,
      { headers: { "Cache-Control": "public, s-maxage=60" } }
    );
  }
}
