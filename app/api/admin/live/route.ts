import { isAdmin } from "@/lib/admin-auth";
import { getLiveCount } from "@/lib/presence";

/** Polled by the admin "Live now" tile. */
export async function GET() {
  if (!(await isAdmin())) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  return Response.json({ live: await getLiveCount() });
}
