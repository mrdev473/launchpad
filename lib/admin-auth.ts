/**
 * Owner-only auth for the /admin dashboard, gated by one env var.
 *
 * The session cookie holds an HMAC keyed by ADMIN_PASSWORD over a fixed
 * string: possessing the token grants admin but never reveals the password,
 * and rotating the password invalidates every issued cookie at once. With
 * ADMIN_PASSWORD unset the dashboard is simply disabled, matching the
 * "all env vars optional" convention.
 */

import { createHmac, timingSafeEqual } from "crypto";
import { cookies } from "next/headers";

export const ADMIN_COOKIE = "cb_admin";

function expectedToken(): string | null {
  const password = process.env.ADMIN_PASSWORD;
  if (!password) return null;
  return createHmac("sha256", password).update("coinblast-admin-v1").digest("hex");
}

/** Both sides are hex HMAC digests, so lengths always match — but guard
 *  anyway since timingSafeEqual throws on unequal lengths. */
function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  return ab.length === bb.length && timingSafeEqual(ab, bb);
}

/** Returns the session token when the password is correct, else null.
 *  Candidates are compared as HMACs, not raw strings, so the comparison is
 *  constant-time regardless of the guess's length. */
export function verifyPassword(candidate: string): string | null {
  const expected = expectedToken();
  if (!expected) return null;
  const candidateToken = createHmac("sha256", candidate)
    .update("coinblast-admin-v1")
    .digest("hex");
  return safeEqual(candidateToken, expected) ? candidateToken : null;
}

export async function isAdmin(): Promise<boolean> {
  // cookies() is read unconditionally (before the env check) so every caller
  // is always rendered dynamically — otherwise a build without ADMIN_PASSWORD
  // would bake /admin into a static page.
  const cookie = (await cookies()).get(ADMIN_COOKIE)?.value;
  const expected = expectedToken();
  return !!expected && !!cookie && safeEqual(cookie, expected);
}
