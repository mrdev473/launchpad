"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { BrandMark } from "@/components/brand-mark";
import { LogoutButton } from "@/components/admin/logout-button";

const Icon = {
  overview: <><rect x="3" y="3" width="8" height="8" rx="1.5" /><rect x="13" y="3" width="8" height="5" rx="1.5" /><rect x="13" y="10" width="8" height="11" rx="1.5" /><rect x="3" y="13" width="8" height="8" rx="1.5" /></>,
  money: <><circle cx="12" cy="12" r="8.5" /><path d="M12 7v10M9.5 9.5h3.75a1.75 1.75 0 0 1 0 3.5h-2.5a1.75 1.75 0 0 0 0 3.5H14.5" /></>,
  coins: <><circle cx="9" cy="9" r="5.5" /><path d="M13.5 7.2a5.5 5.5 0 1 1-6.3 6.3" /></>,
  creators: <><circle cx="9" cy="8" r="3.5" /><path d="M3 20a6 6 0 0 1 12 0M16 4.5a3.5 3.5 0 0 1 0 7M21 20a6 6 0 0 0-4.5-5.8" /></>,
  traffic: <><path d="M3 18l5-6 4 3 5-8 4 5" /><path d="M3 21h18" /></>,
  reports: <><path d="M4 5a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H9l-5 4V5Z" /><path d="M12 7v4M12 14h.01" /></>,
};

export const ADMIN_NAV: { href: string; label: string; icon: ReactNode }[] = [
  { href: "/admin", label: "Overview", icon: Icon.overview },
  { href: "/admin/money", label: "Money", icon: Icon.money },
  { href: "/admin/coins", label: "Coins", icon: Icon.coins },
  { href: "/admin/creators", label: "Creators", icon: Icon.creators },
  { href: "/admin/traffic", label: "Traffic", icon: Icon.traffic },
  { href: "/admin/reports", label: "Reports", icon: Icon.reports },
];

function Svg({ children }: { children: ReactNode }) {
  return (
    <svg viewBox="0 0 24 24" className="size-[18px] shrink-0" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      {children}
    </svg>
  );
}

/**
 * Admin frame: a left nav on desktop, a top bar plus scrolling tabs on phones.
 * Replaces the public site's shell on every /admin route.
 */
export function AdminShell({ children, badges, network }: { children: ReactNode; badges: Record<string, number>; network: string }) {
  const pathname = usePathname();
  const isActive = (href: string) => (href === "/admin" ? pathname === "/admin" : pathname.startsWith(href));

  const links = ADMIN_NAV.map((n) => {
    const active = isActive(n.href);
    const badge = badges[n.href];
    return (
      <Link
        key={n.href}
        href={n.href}
        className={`flex shrink-0 items-center gap-2.5 rounded-lg px-3 py-2 text-sm transition-colors ${active ? "bg-white/[0.08] text-zinc-50" : "text-zinc-400 hover:bg-white/[0.04] hover:text-zinc-100"}`}
      >
        <Svg>{n.icon}</Svg>
        <span className="font-medium">{n.label}</span>
        {badge ? <span className="ml-auto rounded-full bg-accent/15 px-1.5 py-px font-mono text-[10px] text-accent">{badge}</span> : null}
      </Link>
    );
  });

  return (
    <div className="flex min-h-full">
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-56 flex-col border-r border-white/[0.06] bg-ink px-3 py-5 lg:flex">
        <Link href="/" className="flex items-center gap-2.5 px-2" aria-label="CoinFast home">
          <span className="brand-tile grid size-9 place-items-center">
            <BrandMark className="size-[22px]" />
          </span>
          <span className="text-sm font-bold tracking-tight">
            CoinFast <span className="font-normal text-zinc-500">admin</span>
          </span>
        </Link>
        <nav className="mt-7 flex flex-col gap-0.5">{links}</nav>
        <div className="mt-auto space-y-3 px-2">
          <div className="flex items-center gap-2 text-xs text-zinc-500">
            <span className="rounded border border-white/10 px-1.5 py-0.5 font-mono text-[10px] uppercase">{network}</span>
            <Link href="/" className="hover:text-zinc-200">
              Back to site →
            </Link>
          </div>
          <LogoutButton />
        </div>
      </aside>

      <div className="flex min-h-full min-w-0 flex-1 flex-col lg:pl-56">
        <header className="sticky top-0 z-30 border-b border-white/[0.06] bg-ink/90 backdrop-blur lg:hidden">
          <div className="flex h-14 items-center justify-between px-4">
            <Link href="/" className="flex items-center gap-2" aria-label="CoinFast home">
              <span className="brand-tile grid size-8 place-items-center">
                <BrandMark className="size-5" />
              </span>
              <span className="text-sm font-bold tracking-tight">
                CoinFast <span className="font-normal text-zinc-500">admin</span>
              </span>
            </Link>
            <LogoutButton />
          </div>
          <nav className="flex gap-1 overflow-x-auto px-3 pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">{links}</nav>
        </header>
        <main className="mx-auto w-full max-w-6xl flex-1 space-y-6 px-4 py-6 sm:px-6 sm:py-8">{children}</main>
      </div>
    </div>
  );
}
