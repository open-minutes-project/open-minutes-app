import { describe, expect, it, test } from "vitest";

import {
  formatDate,
  formatMeetingDate,
  inputDateTime,
  formatMeetingTime,
  formatTimestamp,
  pickLocale,
} from "./dates.ts";

/**
 * Intl puts narrow no-break spaces before AM/PM; compare with plain ones.
 * @param text Formatted text.
 * @returns The text with every space a plain one.
 */
const plain = (text: string): string => text.replaceAll(/\s/gu, " ");

describe("pickLocale", () => {
  it("takes the most preferred supported language", () => {
    expect(pickLocale("en-GB,en;q=0.9")).toBe("en-GB");
    expect(pickLocale("fr;q=0.5, de-DE")).toBe("de-DE");
  });

  it("falls back to en-US for missing, wildcard or invalid headers", () => {
    expect(pickLocale(null)).toBe("en-US");
    expect(pickLocale("")).toBe("en-US");
    expect(pickLocale("*")).toBe("en-US");
    expect(pickLocale("not a tag!!")).toBe("en-US");
  });
});

describe("formatDate", () => {
  it("writes full, month and year dates in the locale", () => {
    expect(formatDate("2020-06-30", "en-US")).toBe("June 30, 2020");
    expect(formatDate("2020-06-30", "en-GB")).toBe("30 June 2020");
    expect(formatDate("2020-06", "en-US")).toBe("June 2020");
    expect(formatDate("2020", "en-US")).toBe("2020");
    expect(formatDate("soon", "en-US")).toBe("soon");
  });
});

describe("meeting dates and times", () => {
  const instant = "2026-12-03T18:00:00Z";
  const zone = "America/Los_Angeles";

  it("keeps the meeting's time zone", () => {
    expect(formatMeetingDate("2026-12-04T05:00:00Z", zone, "en-US")).toBe(
      "December 3, 2026",
    );
  });

  it("writes the start in the visitor's locale", () => {
    expect(plain(formatMeetingTime(instant, zone, "en-US"))).toBe(
      "Thursday, December 3, 2026 at 10:00 AM PST",
    );
    expect(plain(formatMeetingTime(instant, zone, "en-GB"))).toMatch(
      /^Thursday,? 3 December 2026 at 10:00 /u,
    );
    expect(plain(formatTimestamp(instant, zone, "en-US"))).toBe(
      "December 3, 2026 at 10:00 AM PST",
    );
  });
});

describe("inputDateTime", () => {
  test("gives the wall-clock date and 24-hour time in the zone", () => {
    expect(
      inputDateTime("2027-01-05T02:00:00Z", "America/Los_Angeles"),
    ).toEqual({ date: "2027-01-04", time: "18:00" });
    expect(inputDateTime("2027-07-01T00:30:00Z", "America/New_York")).toEqual({
      date: "2027-06-30",
      time: "20:30",
    });
  });
});
