/**
 * On-chain token metadata (IMemeLauncher.TokenParams: logo, description, website, socials).
 * Byte limits mirror the contract; both the server (`buildLaunchArgs`) and the client (`buildLaunchWrite`)
 * use this module so the encoded calldata is identical. Isomorphic: no server-only imports.
 */

export const ON_CHAIN_LIMITS = {
  /** image URI: `ipfs://<cid>` preferred, https allowed */
  logo: 256,
  description: 400,
  website: 200,
  /** X / Twitter URL */
  socials: 200,
} as const

export interface OnChainMetadata {
  logo: string
  description: string
  website: string
  socials: string
}

const encoder = new TextEncoder()

export function utf8Bytes(s: string): number {
  return encoder.encode(s).length
}

/**
 * Cut `s` down to at most `maxBytes` UTF-8 bytes without splitting a code point (so the result is always
 * valid UTF-8 and re-encodes to <= maxBytes). Surrogate pairs (emoji) are kept together.
 */
export function truncateUtf8(s: string, maxBytes: number): string {
  if (maxBytes <= 0) return ''
  if (utf8Bytes(s) <= maxBytes) return s
  let bytes = 0
  let out = ''
  for (const ch of s) {
    const n = utf8Bytes(ch)
    if (bytes + n > maxBytes) break
    bytes += n
    out += ch
  }
  return out
}

/** A URI that would not fit on-chain is dropped rather than truncated (a cut URL is useless). */
function uriOrEmpty(value: string | null | undefined, maxBytes: number): string {
  const v = value?.trim() ?? ''
  return v && utf8Bytes(v) <= maxBytes ? v : ''
}

/**
 * Map a launch's stored fields onto the four TokenParams metadata strings, applying the byte limits.
 * `logoUri` is the resolved on-chain logo (ipfs:// or https); `twitter` becomes `socials`.
 */
export function onChainMetadata(input: { logoUri?: string | null; description?: string | null; website?: string | null; twitter?: string | null }): OnChainMetadata {
  return {
    logo: uriOrEmpty(input.logoUri, ON_CHAIN_LIMITS.logo),
    description: truncateUtf8((input.description ?? '').trim(), ON_CHAIN_LIMITS.description),
    website: truncateUtf8((input.website ?? '').trim(), ON_CHAIN_LIMITS.website),
    socials: truncateUtf8((input.twitter ?? '').trim(), ON_CHAIN_LIMITS.socials),
  }
}
