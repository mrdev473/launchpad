import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import { SolanaProviders } from "@/components/solana-providers";
import { AppShell } from "@/components/app-shell";
import { EvmProviders } from "@/components/evm-providers";
import { ChainProvider } from "@/lib/chain-context";
import { TrackBeacon } from "@/components/track-beacon";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  metadataBase: new URL("https://coinfast.fun"),
  title: "CoinFast — Launch a meme coin in a minute. Free.",
  description:
    "Free meme coin launches on Solana. Your coin trades the second it's live, liquidity is locked, and you earn 0.25% of every trade. More chains coming.",
  openGraph: {
    title: "CoinFast — Launch a meme coin in a minute. Free.",
    description:
      "Free launch. Locked liquidity. You earn 0.25% of every trade.",
    url: "https://coinfast.fun",
    siteName: "CoinFast",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "CoinFast — Launch a meme coin in a minute. Free.",
    description:
      "Free launch. Locked liquidity. You earn 0.25% of every trade.",
  },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col bg-ink text-zinc-100">
        <TrackBeacon />
        <SolanaProviders>
          <EvmProviders>
            <ChainProvider>
              <AppShell>{children}</AppShell>
            </ChainProvider>
          </EvmProviders>
        </SolanaProviders>
      </body>
    </html>
  );
}
