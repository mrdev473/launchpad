"use client";

import dynamic from "next/dynamic";
import { useAccount, useConnect, useDisconnect, useSwitchChain } from "wagmi";
import { useActiveChain, type ChainKey } from "@/lib/chain-context";
import { robinhood } from "@/lib/evm/chain";
import { shortAddr } from "@/lib/format";

const WalletMultiButton = dynamic(
  () => import("@solana/wallet-adapter-react-ui").then((m) => m.WalletMultiButton),
  { ssr: false, loading: () => <div className="h-10 w-[120px] rounded-xl bg-white/[0.04]" aria-hidden /> }
);

/** One wallet button that follows the active chain: Solana wallet-adapter or the EVM wallet. */
export function ConnectButton({ chain: forced }: { chain?: ChainKey }) {
  const { chain: active } = useActiveChain();
  const chain = forced ?? active;
  if (chain === "solana") return <WalletMultiButton />;
  return <EvmConnectButton />;
}

export function EvmConnectButton({ className = "" }: { className?: string }) {
  const { address, isConnected, chainId } = useAccount();
  const { connect, connectors, isPending } = useConnect();
  const { disconnect } = useDisconnect();
  const { switchChain, isPending: switching } = useSwitchChain();
  const wrongChain = isConnected && chainId !== robinhood.chainId;

  if (!isConnected) {
    const connector = connectors[0];
    return (
      <button
        type="button"
        disabled={!connector || isPending}
        onClick={() => connector && connect({ connector, chainId: robinhood.chainId })}
        className={`wallet-adapter-button wallet-adapter-button-trigger ${className}`}
        title={connector ? "Connect an EVM wallet (MetaMask, Rabby, Phantom)" : "No EVM wallet found"}
      >
        {isPending ? "Connecting…" : connector ? "Select Wallet" : "Install MetaMask"}
      </button>
    );
  }
  if (wrongChain) {
    return (
      <button type="button" disabled={switching} onClick={() => switchChain({ chainId: robinhood.chainId })} className={`wallet-adapter-button !border-warn/50 !text-warn ${className}`}>
        {switching ? "Switching…" : "Switch to Robinhood"}
      </button>
    );
  }
  return (
    <button type="button" onClick={() => disconnect()} className={`wallet-adapter-button ${className}`} title="Disconnect">
      <span className="mr-1.5 inline-block size-2 rounded-full bg-accent" />
      {shortAddr(address ?? "", 4)}
    </button>
  );
}
