"use client";

import { useState, type ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { WagmiProvider, createConfig, http, injected } from "wagmi";
import { robinhood } from "@/lib/evm/chain";

/**
 * EVM wallet layer for Robinhood Chain: wagmi with the injected connector
 * (MetaMask, Rabby, Phantom's EVM side, Coinbase Wallet…). No WalletConnect
 * modal yet — email/social login comes with Phase 3.
 */
const config = createConfig({
  chains: [robinhood.chain],
  connectors: [injected()],
  transports: { [robinhood.chainId]: http(robinhood.rpc.browser) },
  ssr: true,
});

export function EvmProviders({ children }: { children: ReactNode }) {
  const [queryClient] = useState(() => new QueryClient());
  return (
    <WagmiProvider config={config}>
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    </WagmiProvider>
  );
}
