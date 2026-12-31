import type { FeedMeeting } from "@pma/db";
import ICAL from "ical.js";
import { describe, expect, test } from "vitest";

import { buildCalendar, escapeText, foldLine } from "./ical.ts";
import { offsetTransitions, vtimezone } from "./time-zone.ts";

const tz = "America/Los_Angeles";

/**
 * A meeting with defaults for fields a test doesn't care about.
 * @param overrides Fields to set.
 * @returns The meeting.
 */
function meeting(overrides: Partial<FeedMeeting> = {}): FeedMeeting {
  return {
    id: "meeting_01m9nx1hnafqv8dves3c34zq0m",
    title: "Business Meeting",
    displayTitle: "Business Meeting",
    status: "scheduled",
    startAt: "2026-12-03T18:00:00Z",
    startTimeUnknown: false,
    endAt: "2026-12-03T20:30:00Z",
    timeZone: tz,
    location: "Public Services Building, 2051 Kaen Road, Oregon City",
    closed: false,
    rescheduledTo: null,
    bodies: [
      { name: "Board of County Commissioners", place: "Clackamas County" },
    ],
    createdAt: "2026-11-20T00:00:00Z",
    updatedAt: "2026-11-21T00:00:00Z",
    ...overrides,
  };
}

const options = {
  name: "Board of County Commissioners meetings",
  description: "Meetings of the Board of County Commissioners.",
  host: "meetings.example.org",
  meetingUrl: (m: { id: string }) =>
    `https://meetings.example.org/meetings/${m.id}`,
  now: "2026-12-12T00:00:00Z",
};

/**
 * Parses a calendar with ical.js, registering its time zones.
 * @param text iCalendar text.
 * @returns The events.
 */
function parse(text: string): ICAL.Event[] {
  const calendar = new ICAL.Component(ICAL.parse(text));
  for (const zone of calendar.getAllSubcomponents("vtimezone")) {
    ICAL.TimezoneService.register(new ICAL.Timezone(zone));
  }
  return calendar.getAllSubcomponents("vevent").map((v) => new ICAL.Event(v));
}

describe("buildCalendar", () => {
  test("names the body and place in each event", () => {
    const council = {
      title: "City Council - Dec 03 2026",
      displayTitle: "City Council",
      bodies: [{ name: "City Council", place: "City of Portland" }],
    };
    const events = parse(
      buildCalendar(
        [meeting(), meeting({ ...council, status: "cancelled" })],
        options,
      ),
    );
    expect(events.map((e) => e.summary)).toEqual([
      "Business Meeting, Board of County Commissioners, Clackamas County",
      "Cancelled: City Council, City of Portland",
    ]);
  });

  test("gives events in the meeting's own time zone", () => {
    const text = buildCalendar([meeting()], options);
    expect(text).toContain(`DTSTART;TZID=${tz}:20261203T100000`);
    const [event] = parse(text);
    expect(event?.startDate.zone.tzid).toBe(tz);
    expect(event?.startDate.toJSDate().toISOString()).toBe(
      "2026-12-03T18:00:00.000Z",
    );
    expect(event?.endDate.toJSDate().toISOString()).toBe(
      "2026-12-03T20:30:00.000Z",
    );
    expect(event?.uid).toBe(
      "meeting_01m9nx1hnafqv8dves3c34zq0m@meetings.example.org",
    );
  });

  test("converts summer meetings with daylight time", () => {
    const [event] = parse(
      buildCalendar(
        [meeting({ startAt: "2026-07-09T01:00:00Z", endAt: null })],
        options,
      ),
    );
    expect(event?.startDate.toString()).toBe("2026-07-08T18:00:00");
    expect(event?.startDate.toJSDate().toISOString()).toBe(
      "2026-07-09T01:00:00.000Z",
    );
  });
});

test("makes a meeting without a start time an all-day event", () => {
  const text = buildCalendar(
    [
      meeting({
        startAt: "2026-12-03T08:00:00Z",
        startTimeUnknown: true,
      }),
    ],
    options,
  );
  expect(text).toContain("DTSTART;VALUE=DATE:20261203\r\n");
  expect(text).not.toContain("DTEND");
  const [event] = parse(text);
  expect(event?.startDate.isDate).toBe(true);
  expect(event?.description).toContain("No start time was published.");
});

describe("buildCalendar changes", () => {
  test("keeps cancelled and rescheduled meetings, marked cancelled", () => {
    const text = buildCalendar(
      [
        meeting({ status: "cancelled" }),
        meeting({
          id: "meeting_2",
          status: "rescheduled",
          rescheduledTo: {
            id: "meeting_3",
            title: "Business Meeting",
            startAt: "2026-12-10T18:00:00Z",
            startTimeUnknown: false,
          },
        }),
      ],
      options,
    );
    const events = parse(text);
    expect(events.map((e) => e.summary)).toEqual([
      "Cancelled: Business Meeting, Board of County Commissioners, Clackamas County",
      "Rescheduled: Business Meeting, Board of County Commissioners, Clackamas County",
    ]);
    expect(
      events.map((e) => e.component.getFirstPropertyValue("status")),
    ).toEqual(["CANCELLED", "CANCELLED"]);
    expect(events[1]?.description).toContain(
      "rescheduled to Thursday, December 10, 2026 at 10:00 AM PST: https://meetings.example.org/meetings/meeting_3",
    );
  });
});

describe("buildCalendar format", () => {
  test("escapes text and folds long lines to 75 octets", () => {
    const text = buildCalendar([meeting()], options);
    for (const line of text.split("\r\n")) {
      expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
    }
    expect(parse(text)[0]?.location).toBe(
      "Public Services Building, 2051 Kaen Road, Oregon City",
    );
    expect(text.endsWith("END:VCALENDAR\r\n")).toBe(true);
  });

  test("is a valid empty calendar with no meetings", () => {
    expect(parse(buildCalendar([], options))).toEqual([]);
  });
});

describe("escapeText", () => {
  test("escapes backslashes, separators and newlines", () => {
    expect(escapeText("a\\b;c,d\ne")).toBe(String.raw`a\\b\;c\,d\ne`);
  });
});

/**
 * Counts a line's UTF-8 octets.
 * @param line A content line.
 * @returns Its size.
 */
function size(line: string): number {
  return new TextEncoder().encode(line).length;
}

describe("foldLine", () => {
  test("never splits a multi-byte character", () => {
    const folded = foldLine(`SUMMARY:${"é".repeat(60)}`);
    const [first = "", ...rest] = folded.split("\r\n ");
    expect([first, ...rest].join("")).toBe(`SUMMARY:${"é".repeat(60)}`);
    expect(size(first)).toBeLessThanOrEqual(75);
    for (const line of rest) expect(size(line)).toBeLessThanOrEqual(74);
  });
});

describe("time zones", () => {
  test("finds US daylight time changes to the minute", () => {
    expect(offsetTransitions(tz, 2026, 2026)).toEqual([
      { at: Date.parse("2026-03-08T10:00:00Z"), from: -480, to: -420 },
      { at: Date.parse("2026-11-01T09:00:00Z"), from: -420, to: -480 },
    ]);
  });

  test("describes a zone without changes with one observance", () => {
    expect(vtimezone("UTC", 2026, 2026)).toEqual([
      "BEGIN:VTIMEZONE",
      "TZID:UTC",
      "BEGIN:STANDARD",
      "DTSTART:19700101T000000",
      "TZOFFSETFROM:+0000",
      "TZOFFSETTO:+0000",
      "END:STANDARD",
      "END:VTIMEZONE",
    ]);
  });
});
