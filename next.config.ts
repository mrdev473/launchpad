import type { NextConfig } from "next";

/** Canonical host once coinfast.fun points at this project (set at cut-over). */
const CANONICAL_HOST = process.env.CANONICAL_HOST; // e.g. "coinfast.fun"
const nextConfig: NextConfig = {
  async redirects() {
    const rules: NonNullable<Awaited<ReturnType<NonNullable<NextConfig["redirects"]>>>> = [];
    // Old CoinFast URLs (paid tool + Robinhood site) that Google and users still have.
    rules.push(
      { source: "/trending", destination: "/copy", permanent: true },
      { source: "/privacy", destination: "/terms", permanent: true },
      { source: "/risk", destination: "/terms", permanent: true },
      { source: "/token/:address", destination: "/coin/:address", permanent: true },
      { source: "/launches", destination: "/", permanent: true },
      { source: "/my-tokens", destination: "/create", permanent: true },
      { source: "/liquidity", destination: "/about", permanent: true },
      { source: "/owner", destination: "/about", permanent: true }
    );
    // Every other host (coinblast.fun, www, *.vercel.app) → the canonical host.
    // API routes are exempt: Vercel Cron calls the jobs on the deployment's own
    // *.vercel.app address, and a redirect there drops the Authorization header.
    if (CANONICAL_HOST) {
      rules.push({
        source: "/:path((?!api/).*)",
        has: [{ type: "host", value: `(?!${CANONICAL_HOST.replace(/\./g, "\\.")}$).*` }],
        destination: `https://${CANONICAL_HOST}/:path*`,
        permanent: true,
      });
    }
    return rules;
  },
};

export default nextConfig;
