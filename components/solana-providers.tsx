"use client";

import { createContext, useContext, useEffect, type ReactNode } from "react";
import { ConnectionProvider, WalletProvider } from "@solana/wallet-adapter-react";
import { WalletModalProvider } from "@solana/wallet-adapter-react-ui";
import { WalletSheetProvider } from "@/components/mobile-wallet-button";
import { rpcEndpoint, type Network } from "@/lib/network";

import "@solana/wallet-adapter-react-ui/styles.css";

// The site runs on mainnet. For local testing without real SOL, set
// NEXT_PUBLIC_NETWORK=devnet in .env.local — there is no user-facing toggle.
const NETWORK: Network =
  process.env.NEXT_PUBLIC_NETWORK === "devnet" ? "devnet" : "mainnet-beta";

const NetworkContext = createContext<{ network: Network }>({
  network: NETWORK,
});

export function useNetwork(): { network: Network } {
  return useContext(NetworkContext);
}

let mwaRegistered = false;

export function SolanaProviders({ children }: { children: ReactNode }) {
  // Register Solana Mobile Wallet Adapter (MWA 2.0) via Wallet Standard with
  // CoinBlast's identity so Android Chrome users connect natively in-place
  // with branded prompts (no forced redirect into Phantom's in-app browser).
  useEffect(() => {
    if (mwaRegistered || typeof window === "undefined") return;
    if (!/Android/i.test(navigator.userAgent)) return;
    mwaRegistered = true;
    import("@solana-mobile/wallet-standard-mobile")
      .then(
        ({
          registerMwa,
          createDefaultAuthorizationCache,
          createDefaultChainSelector,
          createDefaultWalletNotFoundHandler,
        }) => {
          registerMwa({
            appIdentity: {
              name: "CoinBlast",
              uri: window.location.origin,
              icon: "/icon.svg",
            },
            authorizationCache: createDefaultAuthorizationCache(),
            chains: [
              NETWORK === "devnet" ? "solana:devnet" : "solana:mainnet",
            ],
            chainSelector: createDefaultChainSelector(),
            onWalletNotFound: createDefaultWalletNotFoundHandler(),
          });
        }
      )
      .catch(() => {
        // Fallback: @solana/wallet-adapter-react still registers default MWA.
      });
  }, []);

  return (
    <NetworkContext.Provider value={{ network: NETWORK }}>
      <ConnectionProvider endpoint={rpcEndpoint(NETWORK)}>
        {/* Empty wallets array: modern wallets (Phantom, Solflare, Backpack)
            and Android MWA self-register through the Wallet Standard. */}
        <WalletProvider wallets={[]} autoConnect>
          <WalletModalProvider>
            <WalletSheetProvider>{children}</WalletSheetProvider>
          </WalletModalProvider>
        </WalletProvider>
      </ConnectionProvider>
    </NetworkContext.Provider>
  );
}
