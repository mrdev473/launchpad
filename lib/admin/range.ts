/** The `?range=` switch shared by the admin charts: how many days back to show. */

export type Range = "7d" | "30d" | "90d";

export const RANGES: { id: Range; label: string; days: number }[] = [
  { id: "7d", label: "7 days", days: 7 },
  { id: "30d", label: "30 days", days: 30 },
  { id: "90d", label: "90 days", days: 90 },
];

export function parseRange(raw: string | string[] | undefined, fallback: Range = "30d"): { id: Range; days: number } {
  const id = (Array.isArray(raw) ? raw[0] : raw) as Range | undefined;
  const hit = RANGES.find((r) => r.id === id) ?? RANGES.find((r) => r.id === fallback)!;
  return { id: hit.id, days: hit.days };
}
