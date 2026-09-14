"use client";

import dynamic from "next/dynamic";
import { useState } from "react";
import { useAccount, useConnect, useDisconnect, useSwitchChain } from "wagmi";
import { MenuIcon, WalletMenu } from "@/components/wallet-menu";
import { useActiveChain, type ChainKey } from "@/lib/chain-context";
import { robinhood } from "@/lib/evm/chain";

const SolanaWalletButton = dynamic(
  () => import("@/components/solana-wallet-button").then((m) => m.SolanaWalletButton),
  { ssr: false, loading: () => <div className="h-11 w-[150px] rounded-[var(--radius-control)] bg-white/[0.04]" aria-hidden /> }
);

/** Copy-to-clipboard with a short "copied" state for the menu label. */
export function useCopied(): [boolean, (text: string) => void] {
  const [copied, setCopied] = useState(false);
  return [
    copied,
    (text: string) => {
      navigator.clipboard?.writeText(text).then(() => {
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
      });
    },
  ];
}

/** One wallet button that follows the active chain: Solana wallet-adapter or the EVM wallet. */
export function ConnectButton({ chain: forced }: { chain?: ChainKey }) {
  const { chain: active } = useActiveChain();
  const chain = forced ?? active;
  if (chain === "solana") return <SolanaWalletButton />;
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
  return <EvmAccountMenu address={address ?? ""} onDisconnect={() => disconnect()} className={className} />;
}

function EvmAccountMenu({ address, onDisconnect, className }: { address: string; onDisconnect: () => void; className: string }) {
  const { connector } = useAccount();
  const [copied, copy] = useCopied();
  return (
    <WalletMenu
      address={address}
      icon={connector?.icon ?? null}
      className={className}
      items={[
        { label: copied ? "Copied" : "Copy address", icon: copied ? MenuIcon.check : MenuIcon.copy, onClick: () => copy(address) },
        { label: "History", icon: MenuIcon.history, href: "/history" },
        { label: "Disconnect", icon: MenuIcon.logout, onClick: onDisconnect, danger: true },
      ]}
    />
  );
}
