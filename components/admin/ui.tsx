import type { ReactNode } from "react";

/** Page title row: what this page is, and an optional action on the right. */
export function PageHeader({ title, description, children }: { title: string; description?: string; children?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-xl font-bold tracking-tight">{title}</h1>
        {description && <p className="mt-1 text-sm text-zinc-500">{description}</p>}
      </div>
      {children}
    </div>
  );
}

/** A bordered section with a small uppercase title. */
export function Card({ title, action, children, className = "" }: { title?: string; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`rounded-xl border border-white/10 bg-white/[0.03] p-5 sm:p-6 ${className}`}>
      {(title || action) && (
        <div className="mb-4 flex items-center justify-between gap-3">
          {title && <h2 className="font-mono text-xs uppercase tracking-[0.2em] text-zinc-500">{title}</h2>}
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

/** Small uppercase label above a chart or list inside a card. */
export function SectionLabel({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <p className={`mb-2 font-mono text-[10px] uppercase tracking-[0.15em] text-zinc-500 ${className}`}>{children}</p>;
}

export type Tone = "neutral" | "good" | "bad" | "warn";

const TONE: Record<Tone, string> = {
  neutral: "",
  good: "text-accent",
  bad: "text-red-300",
  warn: "text-warn",
};

/** One number with a label above and a short note below. */
export function Tile({ label, value, sub, tone = "neutral", title }: { label: ReactNode; value: ReactNode; sub?: ReactNode; tone?: Tone; title?: string }) {
  return (
    <div className="flex min-w-0 flex-col rounded-xl border border-white/10 bg-white/[0.03] p-4 sm:p-5" title={title}>
      <p className="text-xs text-zinc-500">{label}</p>
      <p className={`mt-1.5 break-words text-xl font-bold leading-tight tabular-nums sm:text-2xl ${TONE[tone]}`}>{value}</p>
      {sub ? <p className="mt-1 text-xs leading-snug text-zinc-600">{sub}</p> : null}
    </div>
  );
}

/** A titled group of tiles or lists that is not boxed itself — boxes inside boxes look cramped. */
export function Section({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section>
      <div className="mb-3 flex items-center justify-between gap-3 px-1">
        <h2 className="font-mono text-xs uppercase tracking-[0.2em] text-zinc-500">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

/** Responsive grid for tiles. */
export function Tiles({ children, cols = 4 }: { children: ReactNode; cols?: 3 | 4 }) {
  return <div className={`grid grid-cols-2 gap-3 ${cols === 3 ? "sm:grid-cols-3" : "sm:grid-cols-4"}`}>{children}</div>;
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="text-sm text-zinc-600">{children}</p>;
}

/** Status pill for job runs, launch states and coin states. */
export function Pill({ children, tone = "neutral" }: { children: ReactNode; tone?: Tone }) {
  const cls =
    tone === "good" ? "bg-accent/15 text-accent" : tone === "bad" ? "bg-red-500/15 text-red-300" : tone === "warn" ? "bg-warn/15 text-warn" : "bg-white/10 text-zinc-300";
  return <span className={`rounded px-1.5 py-px font-mono text-[10px] uppercase ${cls}`}>{children}</span>;
}

/** Table shell with the shared header styling; pass <thead> and <tbody>. */
export function Table({ children, minWidth = 640 }: { children: ReactNode; minWidth?: number }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-xs [&_tbody]:divide-y [&_tbody]:divide-white/5 [&_th]:py-2 [&_th]:pr-2 [&_th]:font-medium [&_thead]:text-left [&_thead]:font-mono [&_thead]:text-[10px] [&_thead]:uppercase [&_thead]:tracking-[0.15em] [&_thead]:text-zinc-500" style={{ minWidth }}>
        {children}
      </table>
    </div>
  );
}

/** Explorer / external link in the admin's muted style. */
export function ExtLink({ href, children, className = "" }: { href: string; children: ReactNode; className?: string }) {
  return (
    <a className={`font-mono text-zinc-400 hover:text-accent ${className}`} href={href} target="_blank" rel="noopener noreferrer">
      {children}
    </a>
  );
}
