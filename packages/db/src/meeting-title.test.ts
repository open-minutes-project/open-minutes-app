import { describe, expect, test } from "vitest";

import {
  meetingDisplayTitle,
  meetingFullName,
  meetingNotice,
  type MeetingStatus,
} from "./index.ts";

const bcc = "Board of County Commissioners";
const council = "City Council";

/**
 * A meeting at noon in Oregon on a local date.
 * @param title Its stored title.
 * @param date Its local date, `YYYY-MM-DD`.
 * @param status Its status.
 * @returns The meeting.
 */
function meeting(title: string, date: string, status: MeetingStatus = "held") {
  const startAt = `${date}T20:00:00Z`;
  return {
    title,
    status,
    startAt,
    timeZone: "America/Los_Angeles",
    location: null,
    startTimeUnknown: false,
    sameTitle: "[]",
  };
}

describe("meetingDisplayTitle", () => {
  test.each([
    ["City Council - Dec 01 2026", council, "2026-12-01", council],
    [
      "Business Meeting (Budget Adoption) - June 17, 2026",
      bcc,
      "2026-06-17",
      "Business Meeting (Budget Adoption)",
    ],
    ["Business Meeting - Sept. 3, 2026", bcc, "2026-09-03", "Business Meeting"],
    [
      "Executive Sessions: BCC, WES and NCPRD - Dec. 15, 2026",
      bcc,
      "2026-12-15",
      "Executive Sessions: BCC, WES and NCPRD",
    ],
    ["Work Session May 5, 2026", council, "2026-05-05", "Work Session"],
    ["June 17, 2026", council, "2026-06-17", council],
  ])("shortens %j", (title, body, date, expected) => {
    expect(meetingDisplayTitle(meeting(title, date), body)).toBe(expected);
  });

  test.each([
    ["Regular Meeting", "2025-05-06"],
    // Another date, so worth showing.
    ["Business Meeting - June 17, 2026", "2026-06-18"],
    // Dates the words around them need.
    ["Approval of the Minutes of June 17, 2026", "2026-06-17"],
    ["Budget Committee, June 16 - June 17, 2026", "2026-06-17"],
    ["Budget Committee, June 16-17, 2026", "2026-06-17"],
  ])("keeps %j", (title, date) => {
    expect(meetingDisplayTitle(meeting(title, date), council)).toBe(title);
  });
});

describe("meetingDisplayTitle edge cases", () => {
  test("compares with the date where the meeting was held", () => {
    const evening = {
      ...meeting("Work Session - Dec 1, 2026", "2026-12-01"),
      // 6 PM on December 1 in Oregon.
      startAt: "2026-12-02T02:00:00Z",
    };
    expect(meetingDisplayTitle(evening, council)).toBe("Work Session");
  });

  test("names the body in place of a cancellation notice", () => {
    for (const [title, date] of [
      [`There will be no ${bcc} meetings Dec. 28, 2026`, "2026-12-28"],
      [`There will be no ${bcc} meetings November 23-30, 2026`, "2026-11-23"],
    ] as const) {
      const cancelled = meeting(title, date, "cancelled");
      expect(meetingDisplayTitle(cancelled, bcc)).toBe(bcc);
      expect(meetingNotice(cancelled)).toBe(title);
    }
    const held = meeting("There will be no quorum", "2026-12-28");
    expect(meetingDisplayTitle(held, bcc)).toBe(held.title);
    expect(meetingNotice(held)).toBeNull();
  });
});

test("meetingFullName names the body once, with its place", () => {
  const body = { name: council, place: "City of Portland" };
  expect(meetingFullName(council, body)).toBe("City Council, City of Portland");
  expect(meetingFullName("City Council · 9:30 AM", body)).toBe(
    "City Council · 9:30 AM, City of Portland",
  );
  expect(meetingFullName("Work Session", body)).toBe(
    "Work Session, City Council, City of Portland",
  );
});
