"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

// The wallet button renders differently depending on localStorage state, so it
// must be client-only to avoid hydration mismatches.
const WalletMultiButton = dynamic(
  () => import("@solana/wallet-adapter-react-ui").then((m) => m.WalletMultiButton),
  { ssr: false, loading: () => <div className="h-10 w-[150px] rounded-xl bg-white/[0.04]" aria-hidden /> }
);

const NAV: { href: string; label: string }[] = [
  { href: "/", label: "Coins" },
  { href: "/create", label: "Launch" },
  { href: "/explore", label: "Explore" },
  { href: "/copy", label: "Copy Coins" },
  { href: "/liquidity", label: "Liquidity" },
  { href: "/create#how", label: "How it works" },
];

const TELEGRAM = process.env.NEXT_PUBLIC_TELEGRAM_URL;
const X_URL = process.env.NEXT_PUBLIC_X_URL;

export function SiteHeader() {
  const pathname = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  // ⌘K focuses the header search anywhere except the home page (which has its own).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k" && pathname !== "/") {
        e.preventDefault();
        inputRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [pathname]);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const term = q.trim();
    router.push(term ? `/?q=${encodeURIComponent(term)}` : "/");
    setOpen(false);
  };

  const isActive = (href: string) => (href === "/" ? pathname === "/" : pathname.startsWith(href.split("#")[0]));

  return (
    <header className="sticky top-0 z-40 border-b border-white/[0.07] bg-[#070908]/85 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-7xl items-center gap-3 px-4 sm:gap-4 sm:px-6">
        <Link href="/" className="flex shrink-0 items-center gap-2.5">
          <span className="grid size-8 place-items-center rounded-[9px] border border-[#00a95c] bg-gradient-to-b from-[#45ffab] via-[#00e57a] to-[#00c065] shadow-[inset_0_1px_0_rgba(255,255,255,0.45),0_2px_8px_-2px_rgba(0,229,122,0.5)]">
            <svg viewBox="0 0 24 24" className="size-[19px]" aria-hidden>
              <path fill="#04170c" d="M12 1L13.99 7.2L19.78 4.22L16.8 10.01L23 12L16.8 13.99L19.78 19.78L13.99 16.8L12 23L10.01 16.8L4.22 19.78L7.2 13.99L1 12L7.2 10.01L4.22 4.22L10.01 7.2Z" />
              <circle cx="12" cy="12" r="4.25" fill="#45ffab" stroke="#04170c" strokeWidth="1.4" />
            </svg>
          </span>
          <span className="text-lg font-bold tracking-tight">
            Coin<span className="text-accent">Blast</span>
          </span>
        </Link>

        <nav className="hidden items-center gap-1 lg:flex">
          {NAV.map((n) => (
            <Link
              key={n.href}
              href={n.href}
              className={`whitespace-nowrap rounded-lg px-2.5 py-1.5 text-[13px] transition-colors ${isActive(n.href) ? "bg-white/[0.06] text-zinc-100" : "text-zinc-400 hover:text-zinc-100"}`}
            >
              {n.label}
            </Link>
          ))}
        </nav>

        <form onSubmit={submit} className="relative ml-auto hidden w-48 xl:block 2xl:w-64">
          <input
            ref={inputRef}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search coins"
            className="field-input h-10 w-full !py-0 pr-12 text-sm"
          />
          <kbd className="pointer-events-none absolute inset-y-0 right-3 grid place-items-center font-mono text-[10px] text-zinc-600">⌘K</kbd>
        </form>

        <div className="ml-auto flex shrink-0 items-center gap-2 xl:ml-0">
          {TELEGRAM && (
            <a className="icon-btn hidden sm:inline-grid" href={TELEGRAM} target="_blank" rel="noopener noreferrer" aria-label="Telegram">
              <svg viewBox="0 0 24 24" className="size-4" fill="currentColor" aria-hidden><path d="M9.04 15.47 8.7 20.2c.49 0 .7-.21.96-.46l2.3-2.2 4.77 3.5c.87.48 1.5.23 1.72-.81l3.12-14.6c.29-1.3-.47-1.8-1.32-1.49L1.9 11.1c-1.25.49-1.23 1.19-.21 1.5l4.66 1.45L17.2 7.2c.51-.33.98-.15.6.19L9.04 15.47Z" /></svg>
            </a>
          )}
          {X_URL && (
            <a className="icon-btn hidden sm:inline-grid" href={X_URL} target="_blank" rel="noopener noreferrer" aria-label="X">
              <svg viewBox="0 0 24 24" className="size-4" fill="currentColor" aria-hidden><path d="M18.9 2H22l-6.8 7.8L23 22h-6.3l-4.9-6.4L6.1 22H3l7.3-8.3L2.4 2h6.4l4.5 5.9L18.9 2Zm-1.1 18.1h1.7L7.3 3.8H5.5l12.3 16.3Z" /></svg>
            </a>
          )}
          <span className="hidden md:block">
            <Link href="/create" className="btn-primary h-10 whitespace-nowrap px-4 text-sm">
              + Launch a coin
            </Link>
          </span>
          <WalletMultiButton />
          <button
            type="button"
            className="icon-btn inline-grid lg:hidden"
            aria-label="Menu"
            aria-expanded={open}
            onClick={() => setOpen((o) => !o)}
          >
            <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
              {open ? <path d="M6 6l12 12M18 6 6 18" /> : <path d="M4 7h16M4 12h16M4 17h16" />}
            </svg>
          </button>
        </div>
      </div>

      {open && (
        <div className="border-t border-white/[0.07] bg-[#070908] px-4 py-4 lg:hidden">
          <form onSubmit={submit} className="mb-3">
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search coins" className="field-input h-10 w-full !py-0 text-sm" />
          </form>
          <nav className="grid gap-1">
            {NAV.map((n) => (
              <Link key={n.href} href={n.href} onClick={() => setOpen(false)} className={`rounded-lg px-3 py-2 text-sm ${isActive(n.href) ? "bg-white/[0.06] text-zinc-100" : "text-zinc-400"}`}>
                {n.label}
              </Link>
            ))}
            <Link href="/create" onClick={() => setOpen(false)} className="btn-primary mt-2 h-10 text-sm">+ Launch a coin</Link>
          </nav>
        </div>
      )}
    </header>
  );
}
