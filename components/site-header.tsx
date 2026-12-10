"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { MobileWalletButton } from "@/components/mobile-wallet-button";

// The wallet button renders differently depending on localStorage state, so it
// must be client-only to avoid hydration mismatches. The loading placeholder
// reserves the button's footprint so the header doesn't shift when it mounts.
const WalletMultiButton = dynamic(
  () =>
    import("@solana/wallet-adapter-react-ui").then(
      (m) => m.WalletMultiButton
    ),
  {
    ssr: false,
    loading: () => (
      <div
        className="h-10 w-[124px] rounded-full bg-white/[0.04] sm:w-[152px]"
        aria-hidden
      />
    ),
  }
);

const BASE_FEE_SOL = Number(process.env.NEXT_PUBLIC_FEE_SOL ?? 0);
const BASE_COST_SOL = +(0.02 + BASE_FEE_SOL).toFixed(2);

interface NavItem {
  href: string;
  label: string;
  badge?: { text: string; tone: "green" | "live" };
  match: (pathname: string) => boolean;
  icon: ReactNode;
}

const NAV_ITEMS: NavItem[] = [
  {
    href: "/",
    label: "Create Coin",
    match: (p) => p === "/",
    icon: (
      <svg
        viewBox="0 0 24 24"
        className="size-4 shrink-0"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden
      >
        <circle cx="12" cy="12" r="9" />
        <path d="M12 8v8M8 12h8" />
      </svg>
    ),
  },
  {
    href: "/liquidity",
    label: "Liquidity",
    match: (p) => p.startsWith("/liquidity"),
    icon: (
      <svg
        viewBox="0 0 24 24"
        className="size-4 shrink-0"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden
      >
        <path d="M12 2.69l5.66 5.66a8 8 0 1 1-11.31 0z" />
      </svg>
    ),
  },
  {
    href: "/copy",
    label: "Copy Coins",
    badge: { text: "NEW", tone: "green" },
    match: (p) => p.startsWith("/copy"),
    icon: (
      <svg
        viewBox="0 0 24 24"
        className="size-4 shrink-0"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden
      >
        <polyline points="22 7 13.5 15.5 8.5 10.5 2 17" />
        <polyline points="16 7 22 7 22 13" />
      </svg>
    ),
  },
  {
    href: "/explore",
    label: "Meta",
    badge: { text: "LIVE", tone: "live" },
    match: (p) => p.startsWith("/explore") || p.startsWith("/launches"),
    icon: (
      <svg
        viewBox="0 0 24 24"
        className="size-4 shrink-0"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden
      >
        <path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z" />
      </svg>
    ),
  },
];

function NavBadge({ badge }: { badge: NonNullable<NavItem["badge"]> }) {
  if (badge.tone === "live") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-red-500/20 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-red-400 ring-1 ring-red-500/30">
        <span className="relative flex size-1.5">
          <span className="absolute inline-flex size-1.5 animate-ping rounded-full bg-red-400 opacity-75" />
          <span className="relative inline-flex size-1.5 rounded-full bg-red-400" />
        </span>
        {badge.text}
      </span>
    );
  }
  return (
    <span className="rounded-full bg-accent/15 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-accent ring-1 ring-accent/30">
      {badge.text}
    </span>
  );
}

export function SiteHeader() {
  const [menuOpen, setMenuOpen] = useState(false);
  const pathname = usePathname();

  // Close the phone menu whenever the page changes.
  const [menuPath, setMenuPath] = useState(pathname);
  if (menuPath !== pathname) {
    setMenuPath(pathname);
    setMenuOpen(false);
  }

  // Lock page scroll behind the open phone menu.
  useEffect(() => {
    document.body.style.overflow = menuOpen ? "hidden" : "";
    return () => {
      document.body.style.overflow = "";
    };
  }, [menuOpen]);

  return (
    <header className="sticky top-0 z-40">
      {/* Slim announcement strip — answers the cost & trust question immediately */}
      <div className="bg-gradient-to-r from-[#00c065] via-[#00e57a] to-[#12d896] px-3 py-1.5 text-center text-[11px] font-bold tracking-wide text-[#04170c] sm:text-xs">
        <span className="sm:hidden">
          ⚡ LAUNCH FROM ~{BASE_COST_SOL} SOL · 100% NON-CUSTODIAL
        </span>
        <span className="hidden sm:inline">
          ⚡ LAUNCH YOUR SOLANA COIN FROM ~{BASE_COST_SOL} SOL — 100%
          NON-CUSTODIAL · FULL SUPPLY IN YOUR WALLET
        </span>
      </div>

      <div className="border-b border-white/[0.07] bg-[#070908]/92 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
          <Link href="/" className="flex shrink-0 items-center gap-2.5">
            <span className="grid size-8 place-items-center rounded-[9px] border border-[#00a95c] bg-gradient-to-b from-[#45ffab] via-[#00e57a] to-[#00c065] shadow-[inset_0_1px_0_rgba(255,255,255,0.45),0_2px_8px_-2px_rgba(0,229,122,0.5)]">
              <svg viewBox="0 0 24 24" className="size-[19px]" aria-hidden>
                <path
                  fill="#04170c"
                  d="M12 1L13.99 7.2L19.78 4.22L16.8 10.01L23 12L16.8 13.99L19.78 19.78L13.99 16.8L12 23L10.01 16.8L4.22 19.78L7.2 13.99L1 12L7.2 10.01L4.22 4.22L10.01 7.2Z"
                />
                <circle
                  cx="12"
                  cy="12"
                  r="4.25"
                  fill="#45ffab"
                  stroke="#04170c"
                  strokeWidth="1.4"
                />
              </svg>
            </span>
            <span className="text-lg font-bold tracking-tight">
              Coin<span className="text-accent">Blast</span>
            </span>
          </Link>

          <nav
            aria-label="Primary"
            className="hidden items-center gap-1 md:flex lg:gap-2"
          >
            {NAV_ITEMS.map((item) => {
              const active = item.match(pathname);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={`flex items-center gap-2 rounded-full px-3.5 py-2 text-sm font-medium transition-colors ${
                    active
                      ? "bg-white/[0.07] text-zinc-100"
                      : "text-zinc-400 hover:bg-white/[0.04] hover:text-zinc-100"
                  }`}
                >
                  <span className={active ? "text-accent" : "text-zinc-500"}>
                    {item.icon}
                  </span>
                  <span>{item.label}</span>
                  {item.badge && <NavBadge badge={item.badge} />}
                </Link>
              );
            })}
          </nav>

          <div className="flex items-center gap-2">
            <div className="site-wallet">
              <MobileWalletButton fallback={<WalletMultiButton />} />
            </div>
            <button
              type="button"
              onClick={() => setMenuOpen((o) => !o)}
              aria-label={menuOpen ? "Close menu" : "Open menu"}
              aria-expanded={menuOpen}
              className="grid size-10 place-items-center rounded-full border border-white/10 bg-white/[0.04] text-zinc-200 transition-colors hover:border-white/20 md:hidden"
            >
              <svg
                viewBox="0 0 24 24"
                className="size-5"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                aria-hidden
              >
                {menuOpen ? (
                  <path d="M6 6l12 12M18 6L6 18" />
                ) : (
                  <path d="M4 7h16M4 12h16M4 17h16" />
                )}
              </svg>
            </button>
          </div>
        </div>
      </div>

      {menuOpen && (
        <nav
          aria-label="Mobile navigation"
          className="h-[calc(100dvh-5.75rem)] overflow-y-auto border-t border-white/[0.07] bg-[#070908]/98 px-4 pb-10 pt-4 backdrop-blur-md md:hidden"
        >
          <ul className="grid gap-1.5">
            {NAV_ITEMS.map((item) => {
              const active = item.match(pathname);
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    onClick={() => setMenuOpen(false)}
                    className={`flex items-center justify-between rounded-xl border px-4 py-3.5 text-base font-medium transition-colors ${
                      active
                        ? "border-accent/30 bg-accent/[0.08] text-zinc-100"
                        : "border-white/[0.06] bg-white/[0.02] text-zinc-300"
                    }`}
                  >
                    <span className="flex items-center gap-3">
                      <span className={active ? "text-accent" : "text-zinc-500"}>
                        {item.icon}
                      </span>
                      <span>{item.label}</span>
                      {item.badge && <NavBadge badge={item.badge} />}
                    </span>
                    <span className="text-zinc-600" aria-hidden>
                      →
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
          <div className="mt-6 flex flex-wrap justify-center gap-x-5 gap-y-2 border-t border-white/[0.06] pt-5 text-xs text-zinc-500">
            <Link href="/launches" onClick={() => setMenuOpen(false)}>
              All Launches
            </Link>
            <Link href="/#how" onClick={() => setMenuOpen(false)}>
              How it works
            </Link>
            <Link href="/#pricing" onClick={() => setMenuOpen(false)}>
              Pricing
            </Link>
            <Link href="/#faq" onClick={() => setMenuOpen(false)}>
              FAQ
            </Link>
          </div>
        </nav>
      )}
    </header>
  );
}
