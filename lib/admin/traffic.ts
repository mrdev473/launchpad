/** Visitor-stat helpers for the admin pages (pure functions over the stats store). */

import type { StatsStore } from "@/lib/stats";

const DAY_MS = 24 * 60 * 60 * 1000;

/** Epoch ms `days` days ago. */
export function msAgo(days: number): number {
  return Date.now() - days * DAY_MS;
}

/** UTC day key, offset days back from today. */
export function dayKey(daysAgo: number): string {
  return new Date(Date.now() - daysAgo * DAY_MS).toISOString().slice(0, 10);
}

export function sumDays(stats: StatsStore, days: number) {
  let pageviews = 0;
  let uniques = 0;
  for (let i = 0; i < days; i++) {
    const day = stats[dayKey(i)];
    if (!day) continue;
    pageviews += day.pageviews;
    uniques += day.visitors.length;
  }
  return { pageviews, uniques };
}

/** One entry per day, oldest first (zero-filled). */
export function trafficByDay(stats: StatsStore, days: number) {
  return Array.from({ length: days }, (_, i) => {
    const key = dayKey(days - 1 - i);
    const day = stats[key];
    return { day: key, pageviews: day?.pageviews ?? 0, uniques: day?.visitors.length ?? 0 };
  });
}

/** Per-country unique visitors over the last `days` days, biggest first. */
export function sumCountries(stats: StatsStore, days: number): [string, number][] {
  const totals: Record<string, number> = {};
  for (let i = 0; i < days; i++) {
    const day = stats[dayKey(i)];
    for (const [code, count] of Object.entries(day?.countries ?? {})) {
      totals[code] = (totals[code] ?? 0) + count;
    }
  }
  return Object.entries(totals).sort((a, b) => b[1] - a[1]);
}

/** "NL" → 🇳🇱 via regional-indicator codepoints. */
export function flagEmoji(code: string): string {
  return String.fromCodePoint(...[...code].map((c) => 0x1f1e6 + c.charCodeAt(0) - 65));
}

const REGION_NAMES = new Intl.DisplayNames(["en"], { type: "region" });

export function countryName(code: string): string {
  try {
    return REGION_NAMES.of(code) ?? code;
  } catch {
    return code;
  }
}
