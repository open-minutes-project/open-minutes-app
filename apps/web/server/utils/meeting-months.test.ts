import { describe, expect, it } from "vitest";

import { pickMonth } from "./meeting-months.ts";

const all = [
  { year: 2026, month: 12, count: 16 },
  { year: 2026, month: 11, count: 18 },
  { year: 2025, month: 6, count: 2 },
];

describe("pickMonth", () => {
  it("shows the latest month unless asked for another", () => {
    const { years, months, shown } = pickMonth(all, Number.NaN, Number.NaN);
    expect(shown).toEqual({ year: 2026, month: 12 });
    expect(years).toEqual([
      { year: 2026, count: 34 },
      { year: 2025, count: 2 },
    ]);
    expect(months.map((m) => m.month)).toEqual([12, 11]);
  });

  it("opens a year's latest month, or the month asked for", () => {
    expect(pickMonth(all, 2025, Number.NaN).shown?.month).toBe(6);
    expect(pickMonth(all, 2026, 11).shown?.month).toBe(11);
  });

  it("falls back when there were no meetings then", () => {
    expect(pickMonth(all, 1999, 3).shown).toEqual({ year: 2026, month: 12 });
    expect(pickMonth(all, 2025, 3).shown).toEqual({ year: 2025, month: 6 });
    expect(pickMonth([], 2026, 1)).toEqual({
      years: [],
      months: [],
      shown: null,
    });
  });
});
