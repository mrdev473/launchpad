import { NextRequest, NextResponse } from "next/server";
import {
  getCopyCoins,
  type CopyCoinsResponse,
  type CopyPlatform,
  type CopyTab,
} from "@/lib/copy-coins";

export const runtime = "nodejs";
export const maxDuration = 30;

export async function GET(req: NextRequest) {
  const params = req.nextUrl.searchParams;
  const platform: CopyPlatform =
    params.get("platform") === "bonk" ? "bonk" : "pump";
  const tab: CopyTab = params.get("tab") === "new" ? "new" : "trending";
  try {
    const data = await getCopyCoins(platform, tab);
    return NextResponse.json(data, {
      headers: {
        "Cache-Control": "public, s-maxage=30, stale-while-revalidate=120",
      },
    });
  } catch (err) {
    console.error("copy-coins failed:", err);
    return NextResponse.json(
      { coins: [], updatedAt: 0 } satisfies CopyCoinsResponse,
      { headers: { "Cache-Control": "public, s-maxage=30" } }
    );
  }
}
