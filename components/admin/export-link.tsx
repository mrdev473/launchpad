/** "Download CSV" link for one admin export. */
export function ExportLink({ kind, label = "CSV" }: { kind: "claims" | "payouts" | "sweeps" | "coins" | "creators" | "launches"; label?: string }) {
  return (
    <a href={`/api/admin/export/${kind}`} className="chip !px-2.5 !py-0.5 text-[11px]" title={`Download every ${kind} row as a CSV file`}>
      <svg viewBox="0 0 24 24" className="size-3" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M12 4v11m0 0 4-4m-4 4-4-4M4 19h16" />
      </svg>
      {label}
    </a>
  );
}
