/** Share links, usable from server and client components. */

export function coinShareUrl(mint: string): string {
  return `https://coinblast.fun/coin/${mint}`;
}

export function xIntentUrl(symbol: string, mint: string): string {
  const text = `$${symbol.toUpperCase()} just launched on CoinBlast 🚀`;
  return `https://x.com/intent/post?text=${encodeURIComponent(text)}&url=${encodeURIComponent(coinShareUrl(mint))}`;
}
