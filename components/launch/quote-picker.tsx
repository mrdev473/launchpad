"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { CoinLogo } from "@/components/coin-logo";
import { ChainMark } from "@/components/chain-mark";
import { QUOTE_ASSETS, QUOTE_CATEGORIES, type QuoteAsset, type QuoteCategory } from "@/lib/quotes/list";

/** Bags-style paired-asset picker: search, category tabs, one list. */
export function QuotePicker({ value, onChange, disabled }: { value: QuoteAsset; onChange: (q: QuoteAsset) => void; disabled?: boolean }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [cat, setCat] = useState<QuoteCategory | "all">("all");
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    inputRef.current?.focus();
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const counts = useMemo(() => {
    const c: Record<string, number> = { all: QUOTE_ASSETS.length };
    for (const a of QUOTE_ASSETS) c[a.category] = (c[a.category] ?? 0) + 1;
    return c;
  }, []);
  const list = useMemo(() => {
    const term = q.trim().toLowerCase();
    return QUOTE_ASSETS.filter((a) => (cat === "all" || a.category === cat) && (!term || a.symbol.toLowerCase().includes(term) || a.name.toLowerCase().includes(term)));
  }, [q, cat]);

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        disabled={disabled}
        onClick={() => setOpen((o) => !o)}
        className="field-input flex h-12 w-full items-center gap-3 text-left disabled:opacity-100"
        aria-haspopup="listbox"
        aria-expanded={open}
      >
        <Icon asset={value} />
        <span className="flex-1 font-semibold">{value.symbol}</span>
        <svg viewBox="0 0 24 24" className="size-4 text-zinc-500" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="m6 9 6 6 6-6" /></svg>
      </button>

      {open && (
        <div className="absolute left-0 right-0 top-full z-40 mt-2 overflow-hidden rounded-2xl border border-white/10 bg-[#0c0e0d] shadow-2xl shadow-black/60">
          <div className="p-2">
            <div className="relative">
              <svg viewBox="0 0 24 24" className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-zinc-500" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
              <input ref={inputRef} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search for stocks, memes, tokens" className="field-input h-11 !pl-10 text-sm" />
            </div>
            <div className="mt-2 flex gap-1 overflow-x-auto rounded-xl border border-white/[0.08] bg-white/[0.02] p-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              {QUOTE_CATEGORIES.filter((c) => c.id === "all" || counts[c.id]).map((c) => (
                <button key={c.id} type="button" onClick={() => setCat(c.id)} className={`shrink-0 rounded-lg px-2.5 py-1.5 text-xs font-semibold ${cat === c.id ? "bg-white/[0.08] text-zinc-100" : "text-zinc-400 hover:text-zinc-100"}`}>
                  {c.label} <span className="ml-0.5 text-zinc-500">{counts[c.id] ?? 0}</span>
                </button>
              ))}
            </div>
          </div>
          <ul role="listbox" className="max-h-72 overflow-y-auto p-2 pt-0">
            {list.length === 0 && <li className="px-3 py-6 text-center text-sm text-zinc-600">No match.</li>}
            {list.map((a) => (
              <li key={a.mint}>
                <button
                  type="button"
                  role="option"
                  aria-selected={a.mint === value.mint}
                  disabled={!a.enabled}
                  onClick={() => {
                    onChange(a);
                    setOpen(false);
                    setQ("");
                  }}
                  className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors ${a.mint === value.mint ? "bg-white/[0.08]" : "hover:bg-white/[0.05]"} disabled:cursor-not-allowed disabled:opacity-50`}
                >
                  <Icon asset={a} />
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold text-zinc-100">{a.symbol}</span>
                    <span className="block truncate text-xs text-zinc-500">{a.name}</span>
                  </span>
                  {!a.enabled && <span className="chip !px-2 !py-0.5 !text-[10px]">soon</span>}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function Icon({ asset }: { asset: QuoteAsset }) {
  if (asset.category === "solana" && asset.symbol === "SOL") {
    return (
      <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-white/[0.06]">
        <ChainMark chain="solana" className="size-4" />
      </span>
    );
  }
  return <CoinLogo src={asset.icon ?? null} symbol={asset.symbol} mint={asset.mint} className="size-8 !rounded-lg" />;
}
