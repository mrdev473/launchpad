/** Number formatting shared by the token page and feed. */

export function fmtUsd(v: number | null | undefined, opts: { compact?: boolean } = {}): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return "—";
  if (opts.compact && Math.abs(v) >= 1000) {
    return "$" + Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 2 }).format(v);
  }
  if (Math.abs(v) >= 1) return "$" + v.toLocaleString("en-US", { maximumFractionDigits: 2 });
  if (v === 0) return "$0";
  // Sub-dollar prices: keep 4 significant digits.
  const digits = Math.max(2, -Math.floor(Math.log10(Math.abs(v))) + 3);
  return "$" + v.toFixed(Math.min(digits, 12));
}

export function fmtSol(v: number | null | undefined, digits = 3): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return "—";
  return `${v.toLocaleString("en-US", { maximumFractionDigits: digits })} SOL`;
}

export function fmtNum(v: number | null | undefined, compact = true): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return "—";
  return Intl.NumberFormat("en-US", compact ? { notation: "compact", maximumFractionDigits: 2 } : { maximumFractionDigits: 0 }).format(v);
}

export function fmtPct(v: number | null | undefined, digits = 2): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return "—";
  return `${v >= 0 ? "+" : ""}${v.toFixed(digits)}%`;
}

export function shortAddr(a: string, n = 4): string {
  return a.length > 2 * n + 1 ? `${a.slice(0, n)}…${a.slice(-n)}` : a;
}
