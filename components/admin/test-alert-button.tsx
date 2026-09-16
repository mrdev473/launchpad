"use client";

import { useState } from "react";

/** Sends one test message to the Telegram alerts chat and shows what came back. */
export function TestAlertButton({ disabled }: { disabled?: boolean }) {
  const [state, setState] = useState<{ busy: boolean; note: string | null; ok: boolean }>({ busy: false, note: null, ok: true });
  const send = async () => {
    setState({ busy: true, note: null, ok: true });
    try {
      const res = await fetch("/api/admin/alerts/test", { method: "POST" });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      setState({ busy: false, note: res.ok ? "Sent. Check your Telegram." : data.error ?? "Failed", ok: res.ok });
    } catch (e) {
      setState({ busy: false, note: e instanceof Error ? e.message : "Failed", ok: false });
    }
  };
  return (
    <span className="flex items-center gap-2">
      {state.note && <span className={`text-xs ${state.ok ? "text-accent" : "text-red-300"}`}>{state.note}</span>}
      <button type="button" onClick={send} disabled={disabled || state.busy} className="btn-secondary h-8 px-3 text-xs disabled:opacity-40">
        {state.busy ? "Sending…" : "Send test message"}
      </button>
    </span>
  );
}
