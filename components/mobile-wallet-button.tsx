"use client";

import { WalletReadyState } from "@solana/wallet-adapter-base";
import { useWallet } from "@solana/wallet-adapter-react";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import {
  CREATE_DRAFT_KEY,
  encodeDraftParam,
  type CreateDraft,
} from "@/lib/create-draft";
import { loadDraft } from "@/lib/draft";
import { trackFunnel } from "@/lib/funnel";
import { explorerUrl } from "@/lib/network";
import { useNetwork } from "@/components/solana-providers";

function walletDeepLinks(): { name: string; desc: string; href: string }[] {
  const target = new URL(window.location.href);
  if (target.pathname === "/") {
    const draft = loadDraft<CreateDraft>(CREATE_DRAFT_KEY);
    if (draft?.form) {
      const encoded = encodeDraftParam(draft.form);
      if (encoded) target.searchParams.set("d", encoded);
    }
  }
  const url = encodeURIComponent(target.toString());
  const ref = encodeURIComponent(window.location.origin);
  return [
    {
      name: "Phantom",
      desc: "Most popular Solana wallet",
      href: `https://phantom.app/ul/browse/${url}?ref=${ref}`,
    },
    {
      name: "Solflare",
      desc: "Fast native Solana wallet",
      href: `https://solflare.com/ul/v1/browse/${url}?ref=${ref}`,
    },
  ];
}

const POPULAR_WALLETS = [
  {
    name: "Phantom",
    desc: "Recommended for Solana",
    url: "https://phantom.app/download",
  },
  {
    name: "Solflare",
    desc: "Web & mobile Solana wallet",
    url: "https://solflare.com/download",
  },
  {
    name: "Backpack",
    desc: "Multi-chain crypto wallet",
    url: "https://backpack.app/download",
  },
];

const PREFERRED_ORDER = ["Phantom", "Solflare", "Backpack", "Mobile Wallet Adapter"];

const noSubscribe = () => () => {};

type Ctx = { needsWalletApp: boolean; setVisible: (open: boolean) => void };
const WalletSheetContext = createContext<Ctx>({
  needsWalletApp: false,
  setVisible: () => {},
});

export function useConnectWallet(): Ctx {
  return useContext(WalletSheetContext);
}

export function WalletSheetProvider({ children }: { children: ReactNode }) {
  const { wallets, wallet, select, connect, connected } = useWallet();
  const phone = useSyncExternalStore(
    noSubscribe,
    () => /iPhone|iPad|iPod|Android/i.test(navigator.userAgent),
    () => false
  );
  const [open, setOpen] = useState(false);

  const usableWallets = useMemo(() => {
    const filtered = wallets.filter(
      (w) =>
        w.readyState === WalletReadyState.Installed ||
        w.readyState === WalletReadyState.Loadable
    );
    return [...filtered].sort((a, b) => {
      if (a.readyState !== b.readyState) {
        return a.readyState === WalletReadyState.Installed ? -1 : 1;
      }
      const ai = PREFERRED_ORDER.indexOf(a.adapter.name);
      const bi = PREFERRED_ORDER.indexOf(b.adapter.name);
      if (ai !== -1 || bi !== -1) {
        return (ai === -1 ? 99 : ai) - (bi === -1 ? 99 : bi);
      }
      return a.adapter.name.localeCompare(b.adapter.name);
    });
  }, [wallets]);

  const hasUsableWallet = usableWallets.length > 0;
  const needsWalletApp = phone && !connected && !hasUsableWallet;

  const setVisible = useCallback((v: boolean) => {
    if (v) trackFunnel("wallet_connect_click");
    setOpen(v);
  }, []);

  // Close on Escape and lock page scroll while modal is open.
  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const handleSelectWallet = (name: (typeof usableWallets)[number]["adapter"]["name"]) => {
    setOpen(false);
    if (wallet?.adapter.name === name) {
      void connect().catch(() => {});
    } else {
      select(name);
    }
  };

  return (
    <WalletSheetContext.Provider value={{ needsWalletApp, setVisible }}>
      {children}
      {open && (
        <div
          className="fixed inset-0 z-[70] flex items-end justify-center bg-black/75 p-0 backdrop-blur-sm sm:items-center sm:p-4"
          onClick={() => setOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Connect wallet"
            className="w-full max-w-[396px] rounded-t-2xl border border-white/[0.1] bg-[#12151b] p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-[0_24px_80px_rgba(0,0,0,0.75)] sm:rounded-2xl sm:p-6"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className="grid size-9 shrink-0 place-items-center rounded-xl border border-white/[0.1] bg-[#181c24]">
                  <svg
                    viewBox="0 0 32 32"
                    fill="none"
                    className="size-6"
                    aria-hidden
                  >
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
                </span>
                <div>
                  <h2 className="text-base font-bold tracking-tight text-zinc-100">
                    {needsWalletApp ? "Open in wallet app" : "Connect Wallet"}
                  </h2>
                  <p className="text-xs text-zinc-400">
                    {needsWalletApp
                      ? "Your coin details carry over automatically"
                      : "Select a Solana wallet to continue"}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close modal"
                className="grid size-8 shrink-0 place-items-center rounded-lg border border-white/[0.08] bg-[#181c23] text-xs text-zinc-400 transition-colors hover:border-white/20 hover:text-zinc-100"
              >
                ✕
              </button>
            </div>

            {/* Body */}
            <div className="mt-5 grid gap-2">
              {needsWalletApp ? (
                walletDeepLinks().map((w) => (
                  <a
                    key={w.name}
                    href={w.href}
                    className="group flex items-center justify-between gap-3 rounded-xl border border-white/[0.08] bg-[#171b23] px-3.5 py-3 transition-colors hover:border-accent/45 hover:bg-[#1c212b]"
                  >
                    <div>
                      <p className="text-sm font-semibold text-zinc-100">
                        Open in {w.name}
                      </p>
                      <p className="text-xs text-zinc-500">{w.desc}</p>
                    </div>
                    <span className="rounded-md bg-accent/15 px-2 py-1 text-[11px] font-semibold text-accent">
                      Open →
                    </span>
                  </a>
                ))
              ) : usableWallets.length > 0 ? (
                usableWallets.map((w) => {
                  const installed = w.readyState === WalletReadyState.Installed;
                  const active =
                    connected && wallet?.adapter.name === w.adapter.name;
                  return (
                    <button
                      key={w.adapter.name}
                      type="button"
                      onClick={() => handleSelectWallet(w.adapter.name)}
                      className={`group flex w-full items-center justify-between gap-3 rounded-xl border px-3.5 py-3 text-left transition-colors ${
                        active
                          ? "border-accent/40 bg-[#141c19]"
                          : "border-white/[0.08] bg-[#171b23] hover:border-accent/45 hover:bg-[#1c212b]"
                      }`}
                    >
                      <span className="flex min-w-0 items-center gap-3">
                        <span className="grid size-9 shrink-0 place-items-center rounded-lg border border-white/[0.08] bg-[#0e1116]">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={w.adapter.icon}
                            alt=""
                            className="size-6 rounded"
                          />
                        </span>
                        <span className="truncate text-sm font-semibold text-zinc-100">
                          {w.adapter.name}
                        </span>
                      </span>
                      {active ? (
                        <span className="shrink-0 rounded-md bg-accent/20 px-2 py-0.5 text-[11px] font-semibold text-accent">
                          Connected
                        </span>
                      ) : installed ? (
                        <span className="shrink-0 rounded-md bg-accent/12 px-2 py-0.5 text-[11px] font-semibold text-accent">
                          Detected
                        </span>
                      ) : (
                        <span className="shrink-0 rounded-md bg-[#222732] px-2 py-0.5 text-[11px] font-medium text-zinc-400">
                          Available
                        </span>
                      )}
                    </button>
                  );
                })
              ) : (
                <>
                  <p className="mb-1 text-xs leading-relaxed text-zinc-400">
                    No Solana wallet extension detected in this browser. Install
                    one to launch your coin:
                  </p>
                  {POPULAR_WALLETS.map((w) => (
                    <a
                      key={w.name}
                      href={w.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center justify-between gap-3 rounded-xl border border-white/[0.08] bg-[#171b23] px-3.5 py-3 transition-colors hover:border-white/20 hover:bg-[#1c212b]"
                    >
                      <div>
                        <p className="text-sm font-semibold text-zinc-100">
                          {w.name}
                        </p>
                        <p className="text-xs text-zinc-500">{w.desc}</p>
                      </div>
                      <span className="rounded-md bg-[#222732] px-2 py-1 text-[11px] font-semibold text-zinc-300">
                        Get ↗
                      </span>
                    </a>
                  ))}
                </>
              )}
            </div>

            {/* Trust footer */}
            <div className="mt-4 flex items-center justify-center gap-1.5 border-t border-white/[0.07] pt-3.5 text-[11px] text-zinc-500">
              <svg
                viewBox="0 0 24 24"
                className="size-3.5 shrink-0 text-zinc-400"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden
              >
                <rect width="18" height="11" x="3" y="11" rx="2" ry="2" />
                <path d="M7 11V7a5 5 0 0 1 10 0v4" />
              </svg>
              <span>Non-custodial · Your keys never leave your wallet</span>
            </div>
          </div>
        </div>
      )}
    </WalletSheetContext.Provider>
  );
}

/** Custom matte header wallet button + connected account dropdown. */
export function MobileWalletButton() {
  const { publicKey, wallet, connected, connecting, disconnect } = useWallet();
  const { setVisible } = useConnectWallet();
  const { network } = useNetwork();
  const mounted = useSyncExternalStore(
    noSubscribe,
    () => true,
    () => false
  );
  const [menuOpen, setMenuOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const onDocClick = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMenuOpen(false);
    };
    document.addEventListener("mousedown", onDocClick);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDocClick);
      window.removeEventListener("keydown", onKey);
    };
  }, [menuOpen]);

  if (!mounted) {
    return (
      <div
        className="h-9 w-[124px] rounded-[10px] bg-[#1a1e26] sm:h-[38px] sm:w-[138px]"
        aria-hidden
      />
    );
  }

  if (!connected || !publicKey) {
    return (
      <button
        type="button"
        onClick={() => setVisible(true)}
        disabled={connecting}
        className="btn-primary h-9 px-3.5 text-[13px] sm:h-[38px] sm:px-4 sm:text-sm"
      >
        {connecting ? "Connecting…" : "Connect Wallet"}
      </button>
    );
  }

  const address = publicKey.toBase58();
  const short = `${address.slice(0, 4)}…${address.slice(-4)}`;

  return (
    <div ref={menuRef} className="relative">
      <button
        type="button"
        onClick={() => setMenuOpen((o) => !o)}
        aria-expanded={menuOpen}
        aria-haspopup="menu"
        className="flex h-9 items-center gap-2 rounded-[10px] border border-white/[0.1] bg-[#161a22] px-3 font-mono text-xs font-medium text-zinc-100 transition-colors hover:border-white/20 hover:bg-[#1c212b] sm:h-[38px] sm:text-[13px]"
      >
        {wallet?.adapter.icon ? (
          /* eslint-disable-next-line @next/next/no-img-element */
          <img
            src={wallet.adapter.icon}
            alt=""
            className="size-4 rounded-sm"
          />
        ) : (
          <span className="size-2 rounded-full bg-accent" />
        )}
        <span>{short}</span>
        <svg
          viewBox="0 0 24 24"
          className={`size-3.5 text-zinc-500 transition-transform ${
            menuOpen ? "rotate-180" : ""
          }`}
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden
        >
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>

      {menuOpen && (
        <div
          role="menu"
          className="absolute right-0 top-[calc(100%+0.5rem)] z-50 w-52 rounded-xl border border-white/[0.1] bg-[#12151b] p-1.5 shadow-[0_18px_48px_rgba(0,0,0,0.65)]"
        >
          <div className="border-b border-white/[0.07] px-2.5 py-2">
            <p className="text-[11px] font-medium text-zinc-400">
              {wallet?.adapter.name ?? "Connected wallet"}
            </p>
            <p className="mt-0.5 truncate font-mono text-[11px] text-zinc-500">
              {address}
            </p>
          </div>
          <div className="mt-1 grid gap-0.5 text-xs">
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                navigator.clipboard.writeText(address);
                setCopied(true);
                setTimeout(() => setCopied(false), 1500);
              }}
              className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-zinc-200 transition-colors hover:bg-[#1a1e26]"
            >
              <span>{copied ? "Address copied ✓" : "Copy address"}</span>
            </button>
            <a
              role="menuitem"
              href={explorerUrl(`account/${address}`, network)}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => setMenuOpen(false)}
              className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-zinc-200 transition-colors hover:bg-[#1a1e26]"
            >
              <span>View on Solscan</span>
              <span className="text-zinc-500">↗</span>
            </a>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setMenuOpen(false);
                setVisible(true);
              }}
              className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-zinc-200 transition-colors hover:bg-[#1a1e26]"
            >
              <span>Switch wallet</span>
            </button>
          </div>
          <div className="mt-1 border-t border-white/[0.07] pt-1">
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setMenuOpen(false);
                void disconnect().catch(() => {});
              }}
              className="flex w-full items-center rounded-lg px-2.5 py-2 text-left text-xs font-medium text-red-400 transition-colors hover:bg-red-500/10"
            >
              Disconnect
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
