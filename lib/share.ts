/** Share links, usable from server and client components. */

export function coinShareUrl(mint: string): string {
  return `https://coinfast.fun/coin/${mint}`;
}

export function xIntentUrl(symbol: string, mint: string): string {
  const text = `$${symbol.toUpperCase()} just launched on CoinFast 🚀`;
  return `https://x.com/intent/post?text=${encodeURIComponent(text)}&url=${encodeURIComponent(coinShareUrl(mint))}`;
}
