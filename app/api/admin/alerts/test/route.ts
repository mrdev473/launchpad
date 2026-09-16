import { NextResponse } from "next/server";
import { isAdmin } from "@/lib/admin-auth";
import { sendTelegram, telegramConfigured } from "@/lib/alerts/telegram";

/** Admin: send a test message to the alerts chat. */
export async function POST() {
  if (!(await isAdmin())) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  if (!telegramConfigured()) return NextResponse.json({ error: "TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID are not set" }, { status: 400 });
  try {
    await sendTelegram("✅ Test message from the CoinFast admin. Alerts are working.");
    return NextResponse.json({ ok: true });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 502 });
  }
}
