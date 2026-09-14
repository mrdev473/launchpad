import type { Metadata } from "next";
import { MyCoins } from "@/components/my-coins";

export const metadata: Metadata = { title: "History — CoinFast", description: "Coins you launched on CoinFast." };

export default function HistoryPage() {
  return (
    <main className="relative flex-1">
      <div className="mx-auto w-full max-w-4xl px-4 pb-24 pt-8 sm:px-6 sm:pt-10">
        <h1 className="text-3xl font-extrabold tracking-tight">History</h1>
        <p className="mt-1 text-zinc-500">Every coin you launched, on this device or with the connected wallet.</p>
        <MyCoins />
      </div>
    </main>
  );
}
