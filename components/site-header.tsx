"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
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
        className="h-10 w-[120px] rounded-full bg-white/[0.04] sm:w-[150px]"
        aria-hidden
      />
    ),
  }
);

const LINKS: { href: string; label: string }[] = [
  { href: "/explore", label: "Explore" },
  { href: "/launches", label: "Launches" },
  { href: "/copy", label: "Copy Coins" },
  { href: "/liquidity", label: "Liquidity" },
  { href: "/#how", label: "How it works" },
  { href: "/#pricing", label: "Pricing" },
  { href: "/#faq", label: "FAQ" },
];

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
    <header className="sticky top-0 z-40 border-b border-white/[0.07] bg-[#070908]/90 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
        <Link href="/" className="flex shrink-0 items-center gap-2.5">
          <span className="grid size-8 place-items-center rounded-[9px] border border-[#00a95c] bg-gradient-to-b from-[#45ffab] via-[#00e57a] to-[#00c065] shadow-[inset_0_1px_0_rgba(255,255,255,0.45),0_2px_8px_-2px_rgba(0,229,122,0.5)]">
            {/* Blast mark: coin mid-explosion */}
            <svg viewBox="0 0 24 24" className="size-[19px]" aria-hidden>
              <path
                fill="#04170c"
                d="M12 1L13.99 7.2L19.78 4.22L16.8 10.01L23 12L16.8 13.99L19.78 19.78L13.99 16.8L12 23L10.01 16.8L4.22 19.78L7.2 13.99L1 12L7.2 10.01L4.22 4.22L10.01 7.2Z"
              />
              <circle cx="12" cy="12" r="4.25" fill="#45ffab" stroke="#04170c" strokeWidth="1.4" />
            </svg>
          </span>
          <span className="text-lg font-bold tracking-tight">
            Coin<span className="text-accent">Blast</span>
            <span className="hidden font-semibold text-zinc-500 min-[400px]:inline">
              .fun
            </span>
          </span>
        </Link>

        <nav className="hidden items-center gap-7 text-sm text-zinc-400 lg:flex">
          <Link
            href="/#create"
            className="relative font-semibold text-zinc-100 transition-colors hover:text-accent"
          >
            Create
            <span className="absolute -right-4 -top-3 rounded bg-gradient-to-b from-[#ff7a6e] to-[#e5484d] px-1 py-px text-[9px] font-bold uppercase text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.35),0_1px_3px_rgba(0,0,0,0.5)]">
              hot
            </span>
          </Link>
          {LINKS.map((l) => (
            <Link
              key={l.href}
              href={l.href}
              className="transition-colors hover:text-zinc-100"
            >
              {l.label}
            </Link>
          ))}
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
            className="grid size-10 place-items-center rounded-full border border-white/10 bg-white/[0.04] text-zinc-200 lg:hidden"
          >
            <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
              {menuOpen ? (
                <path d="M6 6l12 12M18 6L6 18" />
              ) : (
                <path d="M4 7h16M4 12h16M4 17h16" />
              )}
            </svg>
          </button>
        </div>
      </div>

      {menuOpen && (
        <nav className="h-[calc(100dvh-4rem)] overflow-y-auto border-t border-white/[0.07] bg-[#070908] px-4 pb-10 pt-3 lg:hidden">
          <Link
            href="/#create"
            onClick={() => setMenuOpen(false)}
            className="btn-primary mb-3 h-12 w-full text-base"
          >
            ⚡ Create a coin
          </Link>
          <ul className="divide-y divide-white/[0.06]">
            {LINKS.map((l) => (
              <li key={l.href}>
                <Link
                  href={l.href}
                  onClick={() => setMenuOpen(false)}
                  className={`flex items-center justify-between py-4 text-base font-medium transition-colors ${
                    pathname === l.href ? "text-accent" : "text-zinc-200"
                  }`}
                >
                  {l.label}
                  <span className="text-zinc-600" aria-hidden>
                    →
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      )}
    </header>
  );
}
