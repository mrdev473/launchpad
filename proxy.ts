import { NextResponse, type NextRequest } from "next/server";

/**
 * Geo-block for comprehensively sanctioned jurisdictions (OFAC) plus Russia
 * and Belarus (EU crypto-asset service restrictions). Country comes from
 * Vercel's edge header; requests without it (crons, local dev) pass.
 * Reviewed with counsel: pending — see PLAN.md §10.
 */
const BLOCKED = new Set(["CU", "IR", "KP", "SY", "RU", "BY"]);

export function proxy(req: NextRequest) {
  const country = req.headers.get("x-vercel-ip-country")?.toUpperCase();
  if (country && BLOCKED.has(country) && !req.nextUrl.pathname.startsWith("/unavailable")) {
    const url = req.nextUrl.clone();
    url.pathname = "/unavailable";
    url.search = "";
    return NextResponse.rewrite(url, { status: 451 });
  }
  return NextResponse.next();
}

export const config = {
  // Everything except static assets, images, uploads and background jobs.
  matcher: ["/((?!_next/static|_next/image|icon.svg|uploads|api/jobs|api/track).*)"],
};
