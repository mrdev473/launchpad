import { activeAlerts } from "@/lib/alerts/check";
import { telegramConfigured } from "@/lib/alerts/telegram";
import { timeAgo } from "@/lib/time-ago";
import { Card, Pill } from "@/components/admin/ui";
import { TestAlertButton } from "@/components/admin/test-alert-button";

/** Strips the Telegram HTML so the same text reads well on the page. */
function plain(html: string): string {
  return html
    .replace(/<[^>]+>/g, "")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
}

/** Open alerts, whether Telegram is wired up, and a test button. */
export async function AlertsCard() {
  const configured = telegramConfigured();
  const alerts = await activeAlerts().catch(() => null);
  return (
    <Card
      title="Alerts"
      action={
        <span className="flex items-center gap-3">
          <Pill tone={configured ? "good" : "warn"}>{configured ? "telegram on" : "telegram off"}</Pill>
          <TestAlertButton disabled={!configured} />
        </span>
      }
    >
      {!configured && (
        <p className="mb-4 rounded-lg border border-warn/30 bg-warn/10 px-4 py-3 text-xs leading-relaxed text-zinc-300">
          Alerts are checked every 15 minutes but nothing is sent yet. To get them in Telegram: open <b>@BotFather</b>, send <code>/newbot</code>, copy the token, then send your new bot
          any message. Set <code>TELEGRAM_BOT_TOKEN</code> and <code>TELEGRAM_CHAT_ID</code> in Vercel and redeploy.
        </p>
      )}
      {alerts === null ? (
        <p className="text-sm text-zinc-600">Alerts table unavailable. Run the database migration.</p>
      ) : alerts.length === 0 ? (
        <p className="text-sm text-zinc-600">Nothing open. Failed jobs, low wallets, stuck launches and new reports show up here.</p>
      ) : (
        <ul className="space-y-1.5 text-xs">
          {alerts.map((a) => (
            <li key={a.key} className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 rounded-lg border border-white/[0.06] px-3 py-2">
              <span className="min-w-0 flex-1 whitespace-pre-wrap text-zinc-200">{plain(a.message)}</span>
              <span className="shrink-0 font-mono text-[10px] text-zinc-600" title={a.lastSentAt ? `sent ${timeAgo(a.lastSentAt)}` : "not sent"}>
                since {timeAgo(a.firstSeenAt)}
                {!a.lastSentAt && " · not sent"}
              </span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
