import type { MeetingMonth } from "@pma/db";

/** The month being shown, and the ones to choose from. */
export interface MonthChoice {
  /** Years with meetings, latest first. */
  years: { year: number; count: number }[];
  /** The shown year's months with meetings, latest first. */
  months: MeetingMonth[];
  /** Null when there are no meetings. */
  shown: { year: number; month: number } | null;
}

/**
 * Picks the month of past meetings to show. A year or month without meetings
 * falls back to the latest that has some.
 * @param all Every month with meetings, latest first.
 * @param year The year asked for, or NaN.
 * @param month The month asked for, or NaN.
 * @returns The choice.
 */
export function pickMonth(
  all: readonly MeetingMonth[],
  year: number,
  month: number,
): MonthChoice {
  const counts = new Map<number, number>();
  for (const m of all) {
    counts.set(m.year, (counts.get(m.year) ?? 0) + m.count);
  }
  const shownYear = counts.has(year) ? year : all[0]?.year;
  const months = all.filter((m) => m.year === shownYear);
  const found = months.find((m) => m.month === month) ?? months[0];
  return {
    years: [...counts].map(([y, count]) => ({ year: y, count })),
    months,
    shown: found ? { year: found.year, month: found.month } : null,
  };
}
