import { NextRequest, NextResponse } from "next/server";
import { FEED_SORTS, listFeed, type FeedSort } from "@/lib/feed";

export const runtime = "nodejs";

/** Home feed: ?sort=mcap|new|volume&q=&cursor=&status=live|graduated&limit= */
export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const sort = (sp.get("sort") ?? "mcap") as FeedSort;
  if (!FEED_SORTS.includes(sort)) return NextResponse.json({ error: "Bad sort" }, { status: 400 });
  const status = sp.get("status");
  const limit = Math.min(Math.max(Number(sp.get("limit")) || 24, 1), 60);
  const page = await listFeed({
    sort,
    q: sp.get("q")?.slice(0, 64) ?? null,
    limit,
    cursor: sp.get("cursor"),
    status: status === "live" || status === "graduated" ? status : null,
    chain: sp.get("chain") === "solana" || sp.get("chain") === "robinhood" ? (sp.get("chain") as "solana" | "robinhood") : null,
  });
  return NextResponse.json(page, {
    headers: { "Cache-Control": "public, s-maxage=5, stale-while-revalidate=20" },
  });
}
