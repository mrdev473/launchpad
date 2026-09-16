import type { FunnelWindow, LaunchFunnel } from "@/lib/admin-data";
import { explorerUrl } from "@/lib/network";
import { shortAddr } from "@/lib/format";
import { timeAgo } from "@/lib/time-ago";
import { Empty, ExtLink, Pill, SectionLabel } from "@/components/admin/ui";

function Row({ name, n, of, tone = "" }: { name: string; n: number; of: number; tone?: string }) {
  const pct = of > 0 ? `${Math.round((n / of) * 100)}%` : "—";
  return (
    <div className="flex items-center justify-between">
      <span className="text-zinc-500">{name}</span>
      <span className={`font-mono tabular-nums ${tone || "text-zinc-200"}`}>
        {n} <span className="text-zinc-600">{pct}</span>
      </span>
    </div>
  );
}

/** One funnel column: started → paid → live, with the leaks called out. */
export function FunnelColumn({ label, w }: { label: string; w: FunnelWindow }) {
  return (
    <div className="rounded-xl border border-white/10 bg-white/[0.03] p-4 text-xs">
      <SectionLabel>{label}</SectionLabel>
      <div className="space-y-1">
        <Row name="Started a launch" n={w.started} of={w.started} />
        <Row name="Paid" n={w.paid} of={w.started} />
        <Row name="Coin live" n={w.done} of={w.started} tone="text-accent" />
        <Row name="Left before paying" n={w.abandoned} of={w.started} tone="text-zinc-400" />
        <Row name="Failed" n={w.failed} of={w.started} tone={w.failed ? "text-red-300" : "text-zinc-400"} />
        <Row name="Refunded" n={w.refunded} of={w.started} tone="text-zinc-400" />
        {w.inFlight > 0 && <Row name="Stuck in progress" n={w.inFlight} of={w.started} tone="text-warn" />}
      </div>
    </div>
  );
}

/** Launches that failed, were refunded, or are still stuck. */
export function FailedLaunches({ items }: { items: LaunchFunnel["failed"] }) {
  if (items.length === 0) return <Empty>None. Every paid launch went through.</Empty>;
  return (
    <ul className="space-y-1.5 text-xs">
      {items.map((f) => (
        <li key={f.id} className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 rounded-lg border border-white/[0.06] px-3 py-2">
          <span className="flex flex-wrap items-baseline gap-x-2">
            <Pill tone={f.status === "refunded" ? "neutral" : f.status === "failed" ? "bad" : "warn"}>{f.status}</Pill>
            <span className="font-semibold text-zinc-200">{f.name}</span>
            <span className="font-mono text-zinc-500">${f.symbol}</span>
            <span className="text-zinc-600">
              {shortAddr(f.creator)} · {f.costSol.toFixed(3)} SOL · {timeAgo(f.at)}
            </span>
          </span>
          <span className="flex gap-3 font-mono text-[10px]">
            {f.paymentSig && <ExtLink href={explorerUrl(`tx/${f.paymentSig}`, "mainnet-beta")} className="text-zinc-500">payment</ExtLink>}
            {f.refundSig && <ExtLink href={explorerUrl(`tx/${f.refundSig}`, "mainnet-beta")} className="text-zinc-500">refund</ExtLink>}
            {f.status === "failed" && !f.refundSig && <span className="text-red-300">not refunded</span>}
          </span>
          {f.error && (
            <p className="w-full truncate text-zinc-500" title={f.error}>
              {f.error}
            </p>
          )}
        </li>
      ))}
    </ul>
  );
}
