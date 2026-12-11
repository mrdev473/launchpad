"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  DEFAULT_DEMO_SIM_CONFIG,
  DEMO_SIM_EVENT,
  DEMO_SIM_STORAGE_KEY,
  computeAmmTokens,
  loadDemoSimConfig,
  nextSimulatedSol,
  patchDemoSimConfig,
  saveDemoSimConfig,
  type DemoSimConfig,
} from "@/lib/demo-sim";

export type TickDirection = "up" | "down" | null;

export interface LiveDemoSimState {
  config: DemoSimConfig;
  /** Current live SOL reserve in the simulated pool. */
  liveSol: number;
  /** Current live token reserve in the simulated pool (AMM constant product). */
  liveTokens: number;
  /** Direction of the latest SOL tick (for subtle color flash). */
  direction: TickDirection;
  /** Update one or more config fields (persists + broadcasts to all tabs). */
  updateConfig: (patch: Partial<DemoSimConfig>) => void;
  /** Apply an immediate SOL delta (e.g. +5 or -3 SOL) and broadcast. */
  nudgeSol: (deltaSol: number) => void;
  /** Jump the live SOL directly to a specific value (clamped to min/max). */
  setLiveSolDirect: (targetSol: number) => void;
  /** Reset live SOL back to baseSol. */
  resetToBase: () => void;
}

export function useDemoSim(): LiveDemoSimState {
  const [config, setConfig] = useState<DemoSimConfig>(DEFAULT_DEMO_SIM_CONFIG);
  const [liveSol, setLiveSol] = useState<number>(
    DEFAULT_DEMO_SIM_CONFIG.baseSol
  );
  const [direction, setDirection] = useState<TickDirection>(null);

  const lastNonceRef = useRef<number>(0);
  const liveSolRef = useRef<number>(DEFAULT_DEMO_SIM_CONFIG.baseSol);
  const flashTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const triggerFlash = useCallback((dir: TickDirection) => {
    setDirection(dir);
    if (flashTimerRef.current) clearTimeout(flashTimerRef.current);
    if (dir) {
      flashTimerRef.current = setTimeout(() => {
        setDirection(null);
      }, 650);
    }
  }, []);

  const applyConfig = useCallback(
    (next: DemoSimConfig, initial = false) => {
      setConfig(next);
      if (initial) {
        const start = next.liveSolOverride ?? next.baseSol;
        lastNonceRef.current = next.nonce;
        liveSolRef.current = start;
        setLiveSol(start);
        return;
      }

      if (next.nonce !== lastNonceRef.current) {
        lastNonceRef.current = next.nonce;
        const target = next.liveSolOverride ?? next.baseSol;
        const prev = liveSolRef.current;
        liveSolRef.current = target;
        setLiveSol(target);
        if (target !== prev) {
          triggerFlash(target > prev ? "up" : "down");
        }
        return;
      }

      // Keep liveSol inside updated min/max bounds.
      if (liveSolRef.current < next.minSol || liveSolRef.current > next.maxSol) {
        const clamped = Math.min(
          next.maxSol,
          Math.max(next.minSol, liveSolRef.current)
        );
        liveSolRef.current = clamped;
        setLiveSol(clamped);
      }
    },
    [triggerFlash]
  );

  // Hydrate from localStorage on mount & listen for same-tab + cross-tab updates.
  useEffect(() => {
    const initial = loadDemoSimConfig();
    Promise.resolve().then(() => applyConfig(initial, true));

    const onCustom = (e: Event) => {
      const detail = (e as CustomEvent<DemoSimConfig>).detail;
      if (detail) applyConfig(detail, false);
    };
    const onStorage = (e: StorageEvent) => {
      if (e.key === DEMO_SIM_STORAGE_KEY) {
        applyConfig(loadDemoSimConfig(), false);
      }
    };

    window.addEventListener(DEMO_SIM_EVENT, onCustom);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener(DEMO_SIM_EVENT, onCustom);
      window.removeEventListener("storage", onStorage);
      if (flashTimerRef.current) clearTimeout(flashTimerRef.current);
    };
  }, [applyConfig]);

  // Live fluctuation interval
  useEffect(() => {
    if (!config.running) return;
    const id = setInterval(() => {
      const prev = liveSolRef.current;
      const next = nextSimulatedSol(prev, config);
      liveSolRef.current = next;
      setLiveSol(next);
      if (next !== prev) {
        triggerFlash(next > prev ? "up" : "down");
      }
    }, config.intervalMs);
    return () => clearInterval(id);
  }, [config, triggerFlash]);

  const updateConfig = useCallback((patch: Partial<DemoSimConfig>) => {
    patchDemoSimConfig(patch);
  }, []);

  const setLiveSolDirect = useCallback((targetSol: number) => {
    const cur = loadDemoSimConfig();
    const clamped = Math.min(
      cur.maxSol,
      Math.max(cur.minSol, Number(targetSol.toFixed(4)))
    );
    saveDemoSimConfig({
      ...cur,
      liveSolOverride: clamped,
      nonce: cur.nonce + 1,
    });
  }, []);

  const nudgeSol = useCallback((deltaSol: number) => {
    const cur = loadDemoSimConfig();
    const nextTarget = Number(
      Math.min(
        cur.maxSol,
        Math.max(cur.minSol, liveSolRef.current + deltaSol)
      ).toFixed(4)
    );
    saveDemoSimConfig({
      ...cur,
      liveSolOverride: nextTarget,
      nonce: cur.nonce + 1,
    });
  }, []);

  const resetToBase = useCallback(() => {
    const cur = loadDemoSimConfig();
    saveDemoSimConfig({
      ...cur,
      liveSolOverride: cur.baseSol,
      nonce: cur.nonce + 1,
    });
  }, []);

  const liveTokens = computeAmmTokens(liveSol, config);

  return {
    config,
    liveSol,
    liveTokens,
    direction,
    updateConfig,
    nudgeSol,
    setLiveSolDirect,
    resetToBase,
  };
}
