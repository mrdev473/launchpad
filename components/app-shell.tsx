"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { BrandMark } from "@/components/brand-mark";

// The wallet button renders differently depending on localStorage state, so it
// must be client-only to avoid hydration mismatches.
const WalletMultiButton = dynamic(
  () => import("@solana/wallet-adapter-react-ui").then((m) => m.WalletMultiButton),
  { ssr: false, loading: () => <div className="h-10 w-[120px] rounded-xl bg-white/[0.04]" aria-hidden /> }
);

const TELEGRAM = process.env.NEXT_PUBLIC_TELEGRAM_URL;
const X_URL = process.env.NEXT_PUBLIC_X_URL;

type Item = { href: string; label: string; icon: ReactNode; primary?: boolean };

const Icon = {
  home: <path d="M3 11.5 12 4l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1v-8.5Z" />,
  explore: <><circle cx="12" cy="12" r="9" /><path d="m15.5 8.5-2 5-5 2 2-5z" /></>,
  copy: <><rect x="9" y="9" width="11" height="11" rx="2" /><path d="M5 15V6a2 2 0 0 1 2-2h9" /></>,
  docs: <><path d="M5 4h9l5 5v11a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1Z" /><path d="M14 4v5h5M8 13h8M8 17h6" /></>,
  plus: <path d="M12 5v14M5 12h14" />,
  search: <><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></>,
};

const NAV: Item[] = [
  { href: "/", label: "Home", icon: Icon.home },
  { href: "/create", label: "Launch", icon: Icon.plus, primary: true },
  { href: "/explore", label: "Explore", icon: Icon.explore },
  { href: "/copy", label: "Copy", icon: Icon.copy },
  { href: "/about", label: "Docs", icon: Icon.docs },
];

function Svg({ children, className = "size-5" }: { children: ReactNode; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      {children}
    </svg>
  );
}

/** App frame: left rail on desktop, top bar with one big search, bottom tabs on phones. */
export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [q, setQ] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const onLaunch = pathname.startsWith("/create");

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        inputRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const term = q.trim();
    router.push(term ? `/?q=${encodeURIComponent(term)}` : "/");
  };

  const isActive = (href: string) => (href === "/" ? pathname === "/" : pathname.startsWith(href));

  return (
    <div className="flex min-h-full">
      {/* Left rail */}
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-[88px] flex-col items-center border-r border-white/[0.06] bg-ink py-5 lg:flex">
        <Link href="/" className="brand-tile grid size-11 place-items-center" aria-label="CoinBlast home">
          <BrandMark className="size-[26px]" />
        </Link>
        <nav className="mt-8 flex flex-col items-center gap-1.5">
          {NAV.map((n) => (
            <Link
              key={n.href}
              href={n.href}
              className={`side-link ${isActive(n.href) ? "side-link-active" : ""} ${n.primary ? "side-link-primary" : ""}`}
            >
              <span className={`grid size-11 place-items-center rounded-xl ${n.primary ? "bg-accent text-[#04170c] shadow-[0_6px_20px_-6px_rgba(0,229,122,0.6)]" : ""}`}>
                <Svg>{n.icon}</Svg>
              </span>
              <span className="text-[11px] font-medium">{n.label}</span>
            </Link>
          ))}
        </nav>
        <div className="mt-auto flex flex-col items-center gap-2">
          {TELEGRAM && (
            <a className="icon-btn inline-grid" href={TELEGRAM} target="_blank" rel="noopener noreferrer" aria-label="Telegram">
              <svg viewBox="0 0 24 24" className="size-4" fill="currentColor" aria-hidden><path d="M9.04 15.47 8.7 20.2c.49 0 .7-.21.96-.46l2.3-2.2 4.77 3.5c.87.48 1.5.23 1.72-.81l3.12-14.6c.29-1.3-.47-1.8-1.32-1.49L1.9 11.1c-1.25.49-1.23 1.19-.21 1.5l4.66 1.45L17.2 7.2c.51-.33.98-.15.6.19L9.04 15.47Z" /></svg>
            </a>
          )}
          {X_URL && (
            <a className="icon-btn inline-grid" href={X_URL} target="_blank" rel="noopener noreferrer" aria-label="X">
              <svg viewBox="0 0 24 24" className="size-4" fill="currentColor" aria-hidden><path d="M18.9 2H22l-6.8 7.8L23 22h-6.3l-4.9-6.4L6.1 22H3l7.3-8.3L2.4 2h6.4l4.5 5.9L18.9 2Zm-1.1 18.1h1.7L7.3 3.8H5.5l12.3 16.3Z" /></svg>
            </a>
          )}
        </div>
      </aside>

      <div className="flex min-h-full min-w-0 flex-1 flex-col lg:pl-[88px]">
        {/* Top bar */}
        <header className="sticky top-0 z-30 border-b border-white/[0.06] bg-ink/85 backdrop-blur">
          <div className="mx-auto flex h-[68px] max-w-7xl items-center gap-3 px-4 sm:px-6">
            <Link href="/" className="brand-tile grid size-9 shrink-0 place-items-center lg:hidden" aria-label="CoinBlast home">
              <BrandMark className="size-[22px]" />
            </Link>
            {!onLaunch && (
              <form onSubmit={submit} className="relative mx-auto w-full max-w-2xl">
                <span className="pointer-events-none absolute inset-y-0 left-4 grid place-items-center text-zinc-500">
                  <Svg className="size-[18px]">{Icon.search}</Svg>
                </span>
                <input
                  ref={inputRef}
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  placeholder="Search coins"
                  className="field-input h-11 w-full !rounded-full !py-0 !pl-11 !pr-14 text-[15px]"
                />
                <kbd className="pointer-events-none absolute inset-y-0 right-4 hidden place-items-center font-mono text-[10px] text-zinc-600 sm:grid">⌘K</kbd>
              </form>
            )}
            <div className={`flex shrink-0 items-center gap-2 ${onLaunch ? "ml-auto" : ""}`}>
              {!onLaunch && (
                <span className="hidden sm:block">
                  <Link href="/create" className="btn-primary h-11 whitespace-nowrap px-5 text-[15px]">
                    <Svg className="size-4">{Icon.plus}</Svg> launch
                  </Link>
                </span>
              )}
              <WalletMultiButton />
            </div>
          </div>
        </header>

        <div className="flex min-h-0 flex-1 flex-col pb-20 lg:pb-0">{children}</div>
      </div>

      {/* Bottom tabs (phones) */}
      <nav className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t border-white/[0.08] bg-ink/95 backdrop-blur lg:hidden" aria-label="Main">
        {NAV.map((n) => (
          <Link key={n.href} href={n.href} className={`flex flex-col items-center gap-1 py-2 text-[10px] font-medium ${isActive(n.href) ? "text-accent" : "text-zinc-400"}`}>
            <span className={`grid size-8 place-items-center rounded-lg ${n.primary ? "bg-accent text-[#04170c]" : ""}`}>
              <Svg>{n.icon}</Svg>
            </span>
            {n.label}
          </Link>
        ))}
      </nav>
    </div>
  );
}
