import type { NextConfig } from "next";

/** Canonical host once coinfast.fun points at this project (set at cut-over). */
const CANONICAL_HOST = process.env.CANONICAL_HOST; // e.g. "coinfast.fun"
/** Where the Robinhood Chain launcher lives until it is folded into this app. */
const ROBIN_APP_URL = process.env.NEXT_PUBLIC_ROBIN_APP_URL ?? "https://robinhood.coinfast.fun";

const nextConfig: NextConfig = {
  async redirects() {
    const rules: NonNullable<Awaited<ReturnType<NonNullable<NextConfig["redirects"]>>>> = [];
    // Old CoinFast (Robinhood site) URLs that Google and users still have.
    rules.push(
      { source: "/trending", destination: "/copy", permanent: true },
      { source: "/privacy", destination: "/terms", permanent: true },
      { source: "/risk", destination: "/terms", permanent: true },
      { source: "/token/:address", destination: `${ROBIN_APP_URL}/token/:address`, permanent: false },
      { source: "/my-tokens", destination: `${ROBIN_APP_URL}/my-tokens`, permanent: false },
      { source: "/liquidity", destination: `${ROBIN_APP_URL}/liquidity`, permanent: false },
      { source: "/owner", destination: `${ROBIN_APP_URL}/owner`, permanent: false }
    );
    // Every other host (coinblast.fun, www, *.vercel.app) → the canonical host.
    if (CANONICAL_HOST) {
      rules.push({
        source: "/:path*",
        has: [{ type: "host", value: `(?!${CANONICAL_HOST.replace(/\./g, "\\.")}$).*` }],
        destination: `https://${CANONICAL_HOST}/:path*`,
        permanent: true,
      });
    }
    return rules;
  },
};

export default nextConfig;
