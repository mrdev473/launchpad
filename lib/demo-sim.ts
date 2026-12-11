/**
 * Client-side configuration & AMM reserve fluctuation engine for the
 * admin-only presentation demo (/admin/demo and /admin/demo/liquidity).
 *
 * State lives in localStorage and broadcasts updates across tabs via the
 * browser's native `storage` event + an in-tab custom event, so the admin can
 * tune pool numbers on /admin (even in a second window/tab) or via the hidden
 * Shift+D drawer and see the Withdraw view react in real time.
 */

export type SimTrend = "volatile" | "bullish" | "bearish" | "calm";

export interface DemoSimConfig {
  /** Base / starting SOL reserve in the simulated pool. */
  baseSol: number;
  /** Minimum SOL reserve floor during live fluctuations. */
  minSol: number;
  /** Maximum SOL reserve ceiling during live fluctuations. */
  maxSol: number;
  /** Base token reserve paired with baseSol (defines constant-product k). */
  baseTokens: number;
  /** Wallet's share of the pool in percent (1–100). */
  sharePct: number;
  /** Maximum single-tick swing percentage (1–30). */
  volatilityPct: number;
  /** Milliseconds between live market ticks (300–5000). */
  intervalMs: number;
  /** Directional bias of the simulated trading activity. */
  trend: SimTrend;
  /** Whether the live fluctuation ticker is active. */
  running: boolean;
  /**
   * Optional instant override for the live SOL reserve (set by quick-nudge
   * buttons or when resetting to a specific figure). Consumed when `nonce`
   * increments.
   */
  liveSolOverride: number | null;
  /** Monotonic counter bumped whenever an instant nudge or reset is issued. */
  nonce: number;
}

export const DEMO_SIM_STORAGE_KEY = "coinblast:demo-sim-config:v1";
export const DEMO_SIM_EVENT = "coinblast:demo-sim-updated";

export const DEFAULT_DEMO_SIM_CONFIG: DemoSimConfig = {
  baseSol: 14.5,
  minSol: 4.5,
  maxSol: 52.0,
  baseTokens: 800_000_000,
  sharePct: 100,
  volatilityPct: 8,
  intervalMs: 1100,
  trend: "volatile",
  running: true,
  liveSolOverride: null,
  nonce: 0,
};

export interface DemoSimPreset {
  id: string;
  label: string;
  description: string;
  patch: Partial<DemoSimConfig>;
}

export const DEMO_SIM_PRESETS: DemoSimPreset[] = [
  {
    id: "steady",
    label: "Early Launch (2–12 SOL)",
    description: "Realistic small-cap launch with active back-and-forth trades",
    patch: {
      baseSol: 4.8,
      minSol: 2.0,
      maxSol: 12.0,
      baseTokens: 800_000_000,
      volatilityPct: 6,
      intervalMs: 1200,
      trend: "volatile",
      running: true,
    },
  },
  {
    id: "hype",
    label: "Hype Pump (10–85 SOL)",
    description: "Strong bullish momentum with quick buyer spikes & pullbacks",
    patch: {
      baseSol: 24.0,
      minSol: 10.0,
      maxSol: 85.0,
      baseTokens: 800_000_000,
      volatilityPct: 11,
      intervalMs: 900,
      trend: "bullish",
      running: true,
    },
  },
  {
    id: "wild",
    label: "Wild Volatility (8–160 SOL)",
    description: "Heavy swings in both directions for dramatic demos",
    patch: {
      baseSol: 42.0,
      minSol: 8.0,
      maxSol: 160.0,
      baseTokens: 800_000_000,
      volatilityPct: 18,
      intervalMs: 750,
      trend: "volatile",
      running: true,
    },
  },
];

function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n));
}

function finiteOr(v: unknown, fallback: number): number {
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : fallback;
}

export function sanitizeDemoSimConfig(
  raw: Partial<DemoSimConfig> | null | undefined
): DemoSimConfig {
  const src = raw ?? {};
  const minSol = clamp(finiteOr(src.minSol, DEFAULT_DEMO_SIM_CONFIG.minSol), 0.01, 100_000);
  const maxSol = clamp(
    finiteOr(src.maxSol, DEFAULT_DEMO_SIM_CONFIG.maxSol),
    minSol,
    1_000_000
  );
  const baseSol = clamp(
    finiteOr(src.baseSol, DEFAULT_DEMO_SIM_CONFIG.baseSol),
    minSol,
    maxSol
  );
  const baseTokens = clamp(
    finiteOr(src.baseTokens, DEFAULT_DEMO_SIM_CONFIG.baseTokens),
    1,
    100_000_000_000_000
  );
  const sharePct = clamp(
    finiteOr(src.sharePct, DEFAULT_DEMO_SIM_CONFIG.sharePct),
    1,
    100
  );
  const volatilityPct = clamp(
    finiteOr(src.volatilityPct, DEFAULT_DEMO_SIM_CONFIG.volatilityPct),
    0.5,
    35
  );
  const intervalMs = clamp(
    Math.round(finiteOr(src.intervalMs, DEFAULT_DEMO_SIM_CONFIG.intervalMs)),
    300,
    5000
  );
  const trend: SimTrend =
    src.trend === "volatile" ||
    src.trend === "bullish" ||
    src.trend === "bearish" ||
    src.trend === "calm"
      ? src.trend
      : DEFAULT_DEMO_SIM_CONFIG.trend;
  const running =
    typeof src.running === "boolean"
      ? src.running
      : DEFAULT_DEMO_SIM_CONFIG.running;
  const liveSolOverride =
    src.liveSolOverride === null || src.liveSolOverride === undefined
      ? null
      : clamp(finiteOr(src.liveSolOverride, baseSol), minSol, maxSol);
  const nonce = Math.max(0, Math.floor(finiteOr(src.nonce, 0)));

  return {
    baseSol,
    minSol,
    maxSol,
    baseTokens,
    sharePct,
    volatilityPct,
    intervalMs,
    trend,
    running,
    liveSolOverride,
    nonce,
  };
}

export function loadDemoSimConfig(): DemoSimConfig {
  if (typeof window === "undefined") return DEFAULT_DEMO_SIM_CONFIG;
  try {
    const raw = localStorage.getItem(DEMO_SIM_STORAGE_KEY);
    if (!raw) return DEFAULT_DEMO_SIM_CONFIG;
    return sanitizeDemoSimConfig(JSON.parse(raw) as Partial<DemoSimConfig>);
  } catch {
    return DEFAULT_DEMO_SIM_CONFIG;
  }
}

export function saveDemoSimConfig(config: DemoSimConfig): DemoSimConfig {
  const clean = sanitizeDemoSimConfig(config);
  if (typeof window !== "undefined") {
    try {
      localStorage.setItem(DEMO_SIM_STORAGE_KEY, JSON.stringify(clean));
      window.dispatchEvent(new CustomEvent(DEMO_SIM_EVENT, { detail: clean }));
    } catch {
      // Ignore storage quota / private-browsing errors.
    }
  }
  return clean;
}

export function patchDemoSimConfig(
  patch: Partial<DemoSimConfig>
): DemoSimConfig {
  const current = loadDemoSimConfig();
  return saveDemoSimConfig({ ...current, ...patch });
}

/**
 * Computes the next simulated SOL reserve using a mean-reverting random walk
 * with occasional whale-trade spikes so the pool moves organically back and
 * forth within [minSol, maxSol].
 */
export function nextSimulatedSol(
  currentSol: number,
  config: DemoSimConfig
): number {
  const { minSol, maxSol, volatilityPct, trend } = config;
  const span = Math.max(0.01, maxSol - minSol);

  // Trend drift + volatility multiplier
  let drift = 0;
  let volScale = 1;
  switch (trend) {
    case "bullish":
      drift = 0.24;
      volScale = 1.05;
      break;
    case "bearish":
      drift = -0.24;
      volScale = 1.05;
      break;
    case "calm":
      drift = 0;
      volScale = 0.35;
      break;
    case "volatile":
    default:
      drift = 0;
      volScale = 1.2;
      break;
  }

  // Soft pull back toward center near bounds so the number keeps bouncing
  // instead of pinning flat against minSol or maxSol.
  const pos = clamp((currentSol - minSol) / span, 0, 1);
  const edgePull = (0.5 - pos) * (trend === "volatile" ? 0.38 : 0.16);

  // Sum of two uniforms for a bell-like trade size, plus occasional 1.8x whale tick.
  const u = (Math.random() + Math.random() - 1); // [-1, 1], centered at 0
  const whale = Math.random() < 0.14 ? 1.75 : 1;
  const maxStepFrac = (volatilityPct / 100) * volScale * whale;

  // Combine percentage move and slight range-proportional step so small SOL
  // values still feel visibly active.
  const signedSignal = clamp(u + drift + edgePull, -1.35, 1.35);
  const rawDelta =
    signedSignal * Math.max(currentSol * maxStepFrac, span * 0.012);

  // Guarantee non-zero visible movement on each tick when running.
  const minVisible = Math.max(0.002, currentSol * 0.0015);
  const delta =
    Math.abs(rawDelta) < minVisible
      ? (Math.random() < 0.5 ? -1 : 1) * minVisible
      : rawDelta;

  const next = clamp(currentSol + delta, minSol, maxSol);
  return Number(next.toFixed(4));
}

/**
 * Constant-product AMM token reserve (x * y = k):
 * When buyers add SOL to the pool, pooled tokens drop proportionally, and
 * when sellers pull SOL out, pooled tokens rise.
 */
export function computeAmmTokens(
  currentSol: number,
  config: DemoSimConfig
): number {
  const safeCurrent = Math.max(0.0001, currentSol);
  const k = Math.max(0.0001, config.baseSol) * Math.max(1, config.baseTokens);
  return k / safeCurrent;
}

export function formatSimSol(amount: number): string {
  if (!Number.isFinite(amount)) return "0";
  const decimals = amount >= 100 ? 2 : amount >= 10 ? 3 : 4;
  return amount.toLocaleString("en-US", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

export function formatSimTokens(amount: number): string {
  if (!Number.isFinite(amount)) return "0";
  if (amount >= 1_000) {
    return Math.round(amount).toLocaleString("en-US");
  }
  return amount.toLocaleString("en-US", { maximumFractionDigits: 2 });
}

/** Generate a realistic base58 Solana transaction signature for simulated withdraws. */
export function fakeSolanaSignature(): string {
  const alphabet =
    "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
  let out = "";
  for (let i = 0; i < 88; i++) {
    out += alphabet[Math.floor(Math.random() * alphabet.length)];
  }
  return out;
}
