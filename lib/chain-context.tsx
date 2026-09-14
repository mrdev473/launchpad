"use client";

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";

export type ChainKey = "solana" | "robinhood";

const KEY = "coinblast:active-chain";

const Ctx = createContext<{ chain: ChainKey; setChain: (c: ChainKey) => void }>({ chain: "solana", setChain: () => {} });

/** Which chain the header's Connect button and the wizard talk to. Remembered per browser. */
export function ChainProvider({ children }: { children: ReactNode }) {
  const [chain, setChainState] = useState<ChainKey>("solana");
  useEffect(() => {
    try {
      const v = localStorage.getItem(KEY);
      // eslint-disable-next-line react-hooks/set-state-in-effect -- localStorage is client-only
      if (v === "robinhood" || v === "solana") setChainState(v);
    } catch {
      /* ignore */
    }
  }, []);
  const setChain = useCallback((c: ChainKey) => {
    setChainState(c);
    try {
      localStorage.setItem(KEY, c);
    } catch {
      /* ignore */
    }
  }, []);
  return <Ctx.Provider value={{ chain, setChain }}>{children}</Ctx.Provider>;
}

export function useActiveChain() {
  return useContext(Ctx);
}
