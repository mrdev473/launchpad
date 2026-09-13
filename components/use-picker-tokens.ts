"use client";

import { useCallback, useEffect, useState } from "react";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { PublicKey } from "@solana/web3.js";
import { useNetwork } from "./solana-providers";
import type { Launch } from "@/lib/launches";

/** A token the connected wallet can pick — from our launch registry or found
 *  on-chain in the wallet (Token-2022 mints with embedded metadata). */
export interface PickerToken {
  mint: string;
  name: string;
  symbol: string;
  image: string | null;
}

export function usePickerTokens(): PickerToken[] {
  const { connection } = useConnection();
  const { publicKey } = useWallet();
  const { network } = useNetwork();
  // Keyed by owner so a disconnect derives an empty list instead of the
  // effect resetting state synchronously.
  const [scan, setScan] = useState<{ owner: string; tokens: PickerToken[] } | null>(
    null
  );
  const owner = publicKey?.toBase58() ?? null;
  const setTokens = useCallback(
    (tokens: PickerToken[]) => {
      if (owner) setScan({ owner, tokens });
    },
    [owner]
  );

  useEffect(() => {
    if (!publicKey) return;
    let cancelled = false;
    (async () => {
      let registry: PickerToken[] = [];
      try {
        const res = await fetch(
          `/api/launches?creator=${publicKey.toBase58()}&network=${network}`
        );
        const data = await res.json();
        registry = ((data.launches ?? []) as Launch[]).map((l) => ({
          mint: l.mint,
          name: l.name,
          symbol: l.symbol,
          image: l.image || null,
        }));
      } catch {
        // Registry unreachable — the on-chain scan below still works.
      }
      if (cancelled) return;
      setTokens(registry);

      try {
        const { TOKEN_2022_PROGRAM_ID, getTokenMetadata } = await import(
          "@solana/spl-token"
        );
        const { value: accounts } =
          await connection.getParsedTokenAccountsByOwner(publicKey, {
            programId: TOKEN_2022_PROGRAM_ID,
          });
        const known = new Set(registry.map((l) => l.mint));
        const held = accounts
          .map((a) => a.account.data.parsed?.info)
          .filter(
            (info) =>
              info?.mint &&
              info.tokenAmount?.amount !== "0" &&
              !known.has(info.mint)
          )
          .slice(0, 8);
        const found = await Promise.all(
          held.map(async (info): Promise<PickerToken | null> => {
            try {
              const meta = await getTokenMetadata(
                connection,
                new PublicKey(info.mint)
              );
              if (!meta?.symbol) return null;
              let image: string | null = null;
              if (meta.uri) {
                const json = await fetch(meta.uri)
                  .then((r) => r.json())
                  .catch(() => null);
                if (typeof json?.image === "string") image = json.image;
              }
              return { mint: info.mint, name: meta.name, symbol: meta.symbol, image };
            } catch {
              return null;
            }
          })
        );
        const extra = found.filter((t): t is PickerToken => t !== null);
        if (!cancelled && extra.length) setTokens([...registry, ...extra]);
      } catch {
        // Public RPCs often block browser scans — the registry list stands.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [publicKey, connection, network, setTokens]);

  return owner && scan?.owner === owner ? scan.tokens : EMPTY;
}

const EMPTY: PickerToken[] = [];
