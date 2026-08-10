/** Format raw units back into a human amount, trimming trailing zeros. */
export function formatRaw(raw: bigint, decimals: number): string {
  const s = raw.toString().padStart(decimals + 1, "0");
  const whole = s.slice(0, s.length - decimals) || "0";
  const frac = decimals ? s.slice(s.length - decimals).replace(/0+$/, "") : "";
  return frac ? `${whole}.${frac}` : whole;
}

/** Parse a human amount ("1,000,000.5") into raw units without float loss. */
export function parseAmount(ui: string, decimals: number): bigint | null {
  const clean = ui.replace(/,/g, "").trim();
  if (!/^\d*\.?\d*$/.test(clean) || clean === "" || clean === ".") return null;
  const [whole, frac = ""] = clean.split(".");
  const fracPadded = frac.slice(0, decimals).padEnd(decimals, "0");
  try {
    return BigInt(whole || "0") * 10n ** BigInt(decimals) + BigInt(fracPadded);
  } catch {
    return null;
  }
}
