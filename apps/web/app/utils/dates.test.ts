import { describe, expect, it, test } from "vitest";

import {
  formatDate,
  formatMeetingDate,
  inputDateTime,
  formatMeetingTime,
  formatMeetingWeekday,
  formatDayInMonth,
  formatMonthShort,
  formatTimestamp,
  meetingDateParts,
  timeBesideDate,
} from "./dates.ts";
import { machineStart } from "./machine-dates.ts";

/**
 * Intl puts narrow no-break spaces before AM/PM; compare with plain ones.
 * @param text Formatted text.
 * @returns The text with every space a plain one.
 */
const plain = (text: string): string => text.replaceAll(/\s/gu, " ");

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

it("splits a meeting's start in its own time zone", () => {
  expect(
    meetingDateParts("2027-01-01T02:30:00Z", "America/Los_Angeles", "en-US"),
  ).toEqual({
    month: "Dec",
    day: "31",
    time: "Thursday, 6:30 PM PST",
    year: "2026",
  });
});

it("names a day and a month briefly", () => {
  const start = "2026-12-18T02:30:00Z";
  expect(formatDayInMonth(start, "America/Los_Angeles", "en-US")).toBe(
    "Thu 17",
  );
  expect(formatMonthShort(12, "en-US")).toBe("Dec");
});

it("adds the year beside a date block only when it's far off", () => {
  const start = "2026-12-18T02:30:00Z";
  const beside = (now: string) =>
    plain(
      timeBesideDate(start, "America/Los_Angeles", "en-US", Date.parse(now)),
    );
  expect(beside("2026-12-28T00:00:00Z")).toBe("Thursday, 6:30 PM PST");
  expect(beside("2028-01-01T00:00:00Z")).toBe("Thursday, 6:30 PM PST (2026)");
});

it("leaves out a start time that isn't known", () => {
  const start = "2026-12-17T08:00:00Z";
  const zone = "America/Los_Angeles";
  expect(formatMeetingTime(start, zone, "en-US", true)).toBe(
    "Thursday, December 17, 2026",
  );
  expect(formatMeetingWeekday(start, zone, "en-US", true)).toBe(
    "Thursday, start time not published",
  );
  expect(timeBesideDate(start, zone, "en-US", Date.parse(start), true)).toBe(
    "Thursday, start time not published",
  );
  const meeting = { startAt: start, timeZone: zone };
  expect(machineStart({ ...meeting, startTimeUnknown: true })).toBe(
    "2026-12-17",
  );
  expect(machineStart({ ...meeting, startTimeUnknown: false })).toBe(start);
});
