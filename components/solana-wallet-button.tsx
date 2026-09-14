"use client";

import { useWallet } from "@solana/wallet-adapter-react";
import { useWalletModal } from "@solana/wallet-adapter-react-ui";
import { useCopied } from "@/components/connect-button";
import { MenuIcon, WalletMenu } from "@/components/wallet-menu";

/** Solana wallet: "Select wallet" opens the picker; connected shows the account menu. */
export function SolanaWalletButton() {
  const wallet = useWallet();
  const { setVisible } = useWalletModal();
  const [copied, copy] = useCopied();
  const address = wallet.publicKey?.toBase58();

  if (!address) {
    return (
      <button type="button" onClick={() => setVisible(true)} disabled={wallet.connecting} className="wallet-adapter-button wallet-adapter-button-trigger">
        {wallet.connecting ? "Connecting…" : "Select wallet"}
      </button>
    );
  }
  return (
    <WalletMenu
      address={address}
      icon={wallet.wallet?.adapter.icon ?? null}
      items={[
        { label: copied ? "Copied" : "Copy address", icon: copied ? MenuIcon.check : MenuIcon.copy, onClick: () => copy(address) },
        { label: "History", icon: MenuIcon.history, href: "/history" },
        { label: "Change wallet", icon: MenuIcon.swap, onClick: () => setVisible(true) },
        { label: "Disconnect", icon: MenuIcon.logout, onClick: () => void wallet.disconnect(), danger: true },
      ]}
    />
  );
}
