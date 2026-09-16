/** Tiny CSV writer: quotes only what needs quoting, UTF-8 with BOM so Excel opens it right. */

export function toCsv(header: string[], rows: (string | number | null | undefined)[][]): string {
  const cell = (v: string | number | null | undefined) => {
    if (v === null || v === undefined) return "";
    const s = typeof v === "number" ? String(v) : v;
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return "﻿" + [header, ...rows].map((r) => r.map(cell).join(",")).join("\r\n") + "\r\n";
}

export function iso(ms: number | Date | null | undefined): string {
  if (!ms) return "";
  return (ms instanceof Date ? ms : new Date(ms)).toISOString();
}
