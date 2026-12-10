import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import Script from "next/script";
import "./globals.css";
import { SolanaProviders } from "@/components/solana-providers";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";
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
  metadataBase: new URL("https://coinblast.fun"),
  title: "CoinBlast — Blast your Solana meme coin into orbit",
  description:
    "Cook your coin, blast it off. Launch a Solana token in under a minute for ~0.02 SOL. Non-custodial: connect your wallet, sign one transaction, done.",
  openGraph: {
    title: "CoinBlast — Blast your Solana meme coin into orbit",
    description:
      "Launch your own Solana token in seconds. No coding required.",
    url: "https://coinblast.fun",
    siteName: "CoinBlast",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "CoinBlast — Blast your Solana meme coin into orbit",
    description:
      "Launch your own Solana token in seconds. No coding required.",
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
          <SiteHeader />
          {children}
          <SiteFooter />
        </SolanaProviders>
        {/* Advendo Media tracking tag — loads on every page */}
        <Script
          src="https://www.advendomedia.com/t.js?ws=56467845-cd17-4e6a-ab15-425038bb3dbb"
          strategy="afterInteractive"
        />
      </body>
    </html>
  );
}
