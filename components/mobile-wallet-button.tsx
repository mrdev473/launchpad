"use client";

import { WalletReadyState } from "@solana/wallet-adapter-base";
import { useWallet } from "@solana/wallet-adapter-react";
import { useWalletModal } from "@solana/wallet-adapter-react-ui";
import {
  createContext,
  useCallback,
  useContext,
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

// Phone browsers (Safari, Chrome on iPhone) have no wallet extension, so the
// standard "Select Wallet" modal has nothing to offer. Wallet apps ship their
// own in-app browser instead: these universal links reopen this exact page
// inside Phantom or Solflare, carrying over any typed coin draft via ?d= so
// the user doesn't start from scratch in the wallet's separate localStorage.
function walletLinks(): { name: string; href: string }[] {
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
    { name: "Phantom", href: `https://phantom.app/ul/browse/${url}?ref=${ref}` },
    {
      name: "Solflare",
      href: `https://solflare.com/ul/v1/browse/${url}?ref=${ref}`,
    },
  ];
}

const noSubscribe = () => () => {};

type Ctx = { needsWalletApp: boolean; setVisible: (open: boolean) => void };
const WalletSheetContext = createContext<Ctx>({
  needsWalletApp: false,
  setVisible: () => {},
});

/**
 * Drop-in for `useWalletModal()`: `setVisible(true)` opens the normal wallet
 * picker, or — on a phone with no wallet available — the "open in your
 * wallet app" sheet.
 */
export function useConnectWallet(): Ctx {
  return useContext(WalletSheetContext);
}

export function WalletSheetProvider({ children }: { children: ReactNode }) {
  const { wallets, connected } = useWallet();
  const { setVisible: setModalVisible } = useWalletModal();
  const phone = useSyncExternalStore(
    noSubscribe,
    () => /iPhone|iPad|iPod|Android/i.test(navigator.userAgent),
    () => false
  );
  const [open, setOpen] = useState(false);

  const hasUsableWallet = wallets.some(
    (w) =>
      w.readyState === WalletReadyState.Installed ||
      w.readyState === WalletReadyState.Loadable
  );
  const needsWalletApp = phone && !connected && !hasUsableWallet;

  const setVisible = useCallback(
    (v: boolean) => {
      if (v) trackFunnel("wallet_connect_click");
      return needsWalletApp ? setOpen(v) : setModalVisible(v);
    },
    [needsWalletApp, setModalVisible]
  );

  return (
    <WalletSheetContext.Provider value={{ needsWalletApp, setVisible }}>
      {children}
      {open && (
        <div
          className="fixed inset-0 z-[70] flex items-end justify-center bg-black/70 backdrop-blur-sm sm:items-center sm:p-4"
          onClick={() => setOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Open in your wallet app"
            className="w-full max-w-md rounded-t-2xl border border-white/10 bg-[#12151b] p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] sm:rounded-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 className="text-lg font-bold">Open in your wallet app</h2>
            <p className="mt-2 text-sm leading-relaxed text-zinc-400">
              On a phone, CoinBlast runs inside your wallet&apos;s built-in
              browser. Tap your wallet — this page opens there with your coin
              details carried over, ready to connect.
            </p>
            <div className="mt-5 grid gap-2.5">
              {walletLinks().map((w) => (
                <a
                  key={w.name}
                  href={w.href}
                  className="btn-secondary h-12 w-full text-base"
                >
                  Open in {w.name}
                </a>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="mt-4 w-full py-2 text-sm text-zinc-500"
            >
              Cancel
            </button>
          </div>
        </div>
      )}
    </WalletSheetContext.Provider>
  );
}

/** Header wallet button: the normal one, or "Connect" → wallet-app sheet. */
export function MobileWalletButton({ fallback }: { fallback: ReactNode }) {
  const { needsWalletApp, setVisible } = useConnectWallet();
  if (!needsWalletApp) return <>{fallback}</>;
  return (
    <button
      type="button"
      onClick={() => setVisible(true)}
      className="btn-primary h-9 px-3.5 text-[13px] sm:h-[38px] sm:px-4 sm:text-sm"
    >
      Connect
    </button>
  );
}
