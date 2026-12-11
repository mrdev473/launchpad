"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { MobileWalletButton } from "@/components/mobile-wallet-button";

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

export function BrandMark({ className = "size-8" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 32 32"
      fill="none"
      className={className}
      aria-hidden
    >
      <rect width="32" height="32" rx="8" fill="#161A22" />
      <rect
        x="0.75"
        y="0.75"
        width="30.5"
        height="30.5"
        rx="7.25"
        stroke="#FFFFFF"
        strokeOpacity="0.12"
        strokeWidth="1.5"
      />
      <path
        d="M16 6.5C10.753 6.5 6.5 10.753 6.5 16C6.5 21.247 10.753 25.5 16 25.5C19.65 25.5 22.82 23.44 24.41 20.42"
        stroke="#F4F4F5"
        strokeWidth="2.6"
        strokeLinecap="round"
      />
      <path
        d="M12.5 19.5L22.5 9.5M22.5 9.5H16.5M22.5 9.5V15.5"
        stroke="#00DC72"
        strokeWidth="2.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function NavBadge({ badge }: { badge: NonNullable<NavItem["badge"]> }) {
  if (badge.tone === "live") {
    return (
      <span className="inline-flex items-center gap-1 rounded-md bg-red-500/15 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-red-400">
        <span className="relative flex size-1.5">
          <span className="absolute inline-flex size-1.5 animate-ping rounded-full bg-red-400 opacity-75" />
          <span className="relative inline-flex size-1.5 rounded-full bg-red-400" />
        </span>
        {badge.text}
      </span>
    );
  }
  return (
    <span className="rounded-md bg-accent/15 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-accent">
      {badge.text}
    </span>
  );
}

export function SiteHeader() {
  const [menuOpen, setMenuOpen] = useState(false);
  const pathname = usePathname();
  const inAdminDemo = pathname.startsWith("/admin/demo");

  const homeHref = inAdminDemo ? "/admin/demo" : "/";
  const navItems = inAdminDemo
    ? NAV_ITEMS.map((item) => {
        if (item.href === "/") {
          return {
            ...item,
            href: "/admin/demo",
            match: (p: string) => p === "/admin/demo",
          };
        }
        if (item.href === "/liquidity") {
          return {
            ...item,
            href: "/admin/demo/liquidity",
            match: (p: string) => p.startsWith("/admin/demo/liquidity"),
          };
        }
        return item;
      })
    : NAV_ITEMS;

  const [menuPath, setMenuPath] = useState(pathname);
  if (menuPath !== pathname) {
    setMenuPath(pathname);
    setMenuOpen(false);
  }

  useEffect(() => {
    document.body.style.overflow = menuOpen ? "hidden" : "";
    return () => {
      document.body.style.overflow = "";
    };
  }, [menuOpen]);

  return (
    <header className="sticky top-0 z-40">
      {/* Subtle, high-trust announcement bar — calm dark tint instead of loud neon */}
      <div className="border-b border-white/[0.06] bg-[#101518] px-3 py-1.5 text-center text-[11px] font-medium text-zinc-400 sm:text-xs">
        <span className="inline-flex items-center gap-2">
          <span className="size-1.5 rounded-full bg-accent" aria-hidden />
          <span className="sm:hidden">
            Base launch{" "}
            <strong className="font-mono font-semibold text-zinc-100">
              ~{BASE_COST_SOL} SOL
            </strong>{" "}
            · 100% non-custodial
          </span>
          <span className="hidden sm:inline">
            Launch a Solana Token-2022 coin from{" "}
            <strong className="font-mono font-semibold text-zinc-100">
              ~{BASE_COST_SOL} SOL
            </strong>{" "}
            · Non-custodial · Full supply straight to your wallet
          </span>
        </span>
      </div>

      <div className="border-b border-white/[0.07] bg-[#0b0d11]/95 backdrop-blur-md">
        <div className="mx-auto flex h-15 max-w-6xl items-center justify-between gap-3 px-4 sm:h-16 sm:px-6">
          <Link href={homeHref} className="flex shrink-0 items-center gap-2.5">
            <BrandMark className="size-8" />
            <span className="text-[17px] font-bold tracking-tight text-zinc-100">
              Coin<span className="text-accent">Blast</span>
            </span>
          </Link>

          <nav
            aria-label="Primary"
            className="hidden items-center gap-1 md:flex"
          >
            {navItems.map((item) => {
              const active = item.match(pathname);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={`flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                    active
                      ? "bg-[#181c24] text-zinc-100"
                      : "text-zinc-400 hover:bg-[#141820] hover:text-zinc-100"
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
            <MobileWalletButton />
            <button
              type="button"
              onClick={() => setMenuOpen((o) => !o)}
              aria-label={menuOpen ? "Close menu" : "Open menu"}
              aria-expanded={menuOpen}
              className="grid size-9 place-items-center rounded-[10px] border border-white/10 bg-[#161a22] text-zinc-200 transition-colors hover:border-white/20 md:hidden"
            >
              <svg
                viewBox="0 0 24 24"
                className="size-5"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.9"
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
          className="h-[calc(100dvh-5.5rem)] overflow-y-auto border-t border-white/[0.07] bg-[#0b0d11] px-4 pb-10 pt-4 md:hidden"
        >
          <ul className="grid gap-1.5">
            {navItems.map((item) => {
              const active = item.match(pathname);
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    onClick={() => setMenuOpen(false)}
                    className={`flex items-center justify-between rounded-xl border px-4 py-3.5 text-[15px] font-medium transition-colors ${
                      active
                        ? "border-accent/35 bg-[#151c19] text-zinc-100"
                        : "border-white/[0.07] bg-[#12151b] text-zinc-300"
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
          <div className="mt-6 flex flex-wrap justify-center gap-x-5 gap-y-2 border-t border-white/[0.07] pt-5 text-xs text-zinc-500">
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
