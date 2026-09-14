import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { isAdmin } from "@/lib/admin-auth";
import { getDb, schema } from "@/lib/db/client";

/** Admin: hide (flag) or show a coin on the public site. */
export async function POST(req: NextRequest) {
  if (!(await isAdmin())) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const body = (await req.json().catch(() => ({}))) as { mint?: unknown; flagged?: unknown };
  if (typeof body.mint !== "string" || typeof body.flagged !== "boolean") {
    return NextResponse.json({ error: "mint and flagged required" }, { status: 400 });
  }
  const [row] = await getDb()
    .update(schema.tokens)
    .set({ flagged: body.flagged })
    .where(eq(schema.tokens.mint, body.mint))
    .returning({ mint: schema.tokens.mint, flagged: schema.tokens.flagged });
  if (!row) return NextResponse.json({ error: "not found" }, { status: 404 });
  return NextResponse.json(row);
}
