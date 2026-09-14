import type { Metadata } from "next";
import { LaunchWizard } from "@/components/launch/launch-wizard";
import { MyCoins } from "@/components/my-coins";

export const metadata: Metadata = {
  title: "Launch a coin — CoinBlast",
  description: "Launch a Solana coin on a bonding curve in seconds: tradable instantly, liquidity locked, graduates to Raydium.",
};

export default function CreatePage() {
  return (
    <main className="relative flex-1">
      <div className="mx-auto w-full max-w-7xl px-4 pb-24 pt-8 sm:px-6 sm:pt-10">
        <LaunchWizard />
        <div className="mt-16">
          <MyCoins />
        </div>
      </div>
    </main>
  );
}
