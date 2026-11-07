"use client";

import { createContext, useContext, type ReactNode } from "react";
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

export function SolanaProviders({ children }: { children: ReactNode }) {
  return (
    <NetworkContext.Provider value={{ network: NETWORK }}>
      <ConnectionProvider endpoint={rpcEndpoint(NETWORK)}>
        {/* Empty wallets array: modern wallets (Phantom, Solflare, Backpack)
            self-register through the Wallet Standard and are auto-detected. */}
        <WalletProvider wallets={[]} autoConnect>
          <WalletModalProvider>
            <WalletSheetProvider>{children}</WalletSheetProvider>
          </WalletModalProvider>
        </WalletProvider>
      </ConnectionProvider>
    </NetworkContext.Provider>
  );
}
