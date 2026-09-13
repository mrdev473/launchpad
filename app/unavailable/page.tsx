import type { Metadata } from "next";

export const metadata: Metadata = { title: "Not available in your region — CoinBlast", robots: { index: false } };

export default function UnavailablePage() {
  return (
    <main className="flex flex-1 items-center justify-center px-4">
      <div className="card max-w-md p-8 text-center">
        <h1 className="text-2xl font-bold">Not available in your region</h1>
        <p className="mt-3 text-sm leading-relaxed text-zinc-400">
          CoinBlast can&apos;t be used from your current location due to sanctions
          rules. Nothing you own on-chain is affected.
        </p>
      </div>
    </main>
  );
}
