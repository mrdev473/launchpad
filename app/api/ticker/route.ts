import { NextResponse } from "next/server";
import { getTickerEvents } from "@/lib/ticker";

export const runtime = "nodejs";

export async function GET() {
  const events = await getTickerEvents().catch(() => []);
  return NextResponse.json({ events }, { headers: { "Cache-Control": "public, s-maxage=15, stale-while-revalidate=30" } });
}
