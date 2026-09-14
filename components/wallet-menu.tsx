"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { shortAddr } from "@/lib/format";

export interface WalletMenuItem {
  label: string;
  icon: React.ReactNode;
  onClick?: () => void;
  href?: string;
  danger?: boolean;
}

/** Bags-style account button: pill with the wallet icon + short address, flat menu underneath. */
export function WalletMenu({ address, icon, items, className = "" }: { address: string; icon?: string | null; items: WalletMenuItem[]; className?: string }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div ref={ref} className={`relative ${className}`}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="menu"
        aria-expanded={open}
        className="flex h-11 items-center gap-2 rounded-[var(--radius-control)] border border-white/[0.12] bg-white/[0.04] pl-1.5 pr-3.5 text-[13px] font-semibold text-zinc-200 transition-colors hover:border-accent/40 hover:bg-white/[0.08]"
      >
        {icon ? (
          /* eslint-disable-next-line @next/next/no-img-element */
          <img src={icon} alt="" className="size-7 rounded-full" />
        ) : (
          <span className="size-7 rounded-full bg-accent/20" />
        )}
        <span className="font-mono">{shortAddr(address, 4)}</span>
        <svg viewBox="0 0 24 24" className={`size-3.5 text-zinc-500 transition-transform ${open ? "rotate-180" : ""}`} fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="m6 9 6 6 6-6" /></svg>
      </button>
      {open && (
        <div role="menu" className="absolute right-0 top-[calc(100%+8px)] z-50 w-56 overflow-hidden rounded-2xl border border-white/[0.1] bg-[#121412] p-1.5 shadow-2xl shadow-black/60">
          <div className="px-3 py-2">
            <p className="font-mono text-[10px] uppercase tracking-[0.15em] text-zinc-500">Connected</p>
            <p className="mt-0.5 truncate font-mono text-xs text-zinc-300">{address}</p>
          </div>
          <div className="my-1 h-px bg-white/[0.06]" />
          {items.map((it) => {
            const cls = `flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-[13px] font-medium transition-colors ${it.danger ? "text-red-300 hover:bg-red-500/10" : "text-zinc-200 hover:bg-white/[0.06]"}`;
            const inner = (
              <>
                <span className="grid size-5 place-items-center text-zinc-500">{it.icon}</span>
                {it.label}
              </>
            );
            return it.href ? (
              <Link key={it.label} href={it.href} role="menuitem" className={cls} onClick={() => setOpen(false)}>{inner}</Link>
            ) : (
              <button key={it.label} type="button" role="menuitem" className={cls} onClick={() => { setOpen(false); it.onClick?.(); }}>{inner}</button>
            );
          })}
        </div>
      )}
    </div>
  );
}

const stroke = { fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
export const MenuIcon = {
  copy: <svg viewBox="0 0 24 24" className="size-4" {...stroke}><rect x="9" y="9" width="13" height="13" rx="2" /><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" /></svg>,
  check: <svg viewBox="0 0 24 24" className="size-4" {...stroke}><path d="m5 12 5 5L20 7" /></svg>,
  history: <svg viewBox="0 0 24 24" className="size-4" {...stroke}><path d="M3 12a9 9 0 1 0 3-6.7L3 8" /><path d="M3 3v5h5" /><path d="M12 7v5l3 2" /></svg>,
  swap: <svg viewBox="0 0 24 24" className="size-4" {...stroke}><path d="M17 3l4 4-4 4" /><path d="M21 7H8" /><path d="M7 21l-4-4 4-4" /><path d="M3 17h13" /></svg>,
  logout: <svg viewBox="0 0 24 24" className="size-4" {...stroke}><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" /><path d="M16 17l5-5-5-5" /><path d="M21 12H9" /></svg>,
};
