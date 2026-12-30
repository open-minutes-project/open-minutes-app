import { afterAll, beforeAll, describe, expect, test } from "vitest";

import {
  getMeeting,
  listBodyMeetings,
  listFeedMeetings,
  meetingLabel,
  search,
  type Db,
} from "./index.ts";
import { createTestDatabase } from "./testing.ts";

const school = "Licton Springs K-8 School";

/**
 * Labels a meeting at 9:30 AM on January 9, 2027 in Seattle.
 * @param location Where it is.
 * @param others The others' start instants and locations.
 * @returns Its label.
 */
function label(location: string | null, ...others: [string, string | null][]) {
  return meetingLabel({
    startAt: "2027-01-09T17:30:00.000Z",
    startTimeUnknown: false,
    timeZone: "America/Los_Angeles",
    location,
    sameTitle: JSON.stringify(
      others.map(([startAt, where]) => ({ startAt, location: where })),
    ),
  });
}

const sameDay = "2027-01-10T00:00:00.000Z";
const nextWeek = "2027-01-14T17:30:00.000Z";

test("never gives a time that isn't known", () => {
  expect(
    meetingLabel({
      startAt: "2027-01-09T08:00:00.000Z",
      startTimeUnknown: 1,
      timeZone: "America/Los_Angeles",
      location: null,
      sameTitle: JSON.stringify([{ startAt: sameDay, location: null }]),
    }),
  ).toBeNull();
});

describe("meetingLabel", () => {
  test("adds nothing to a title of its own", () => {
    expect(label(school)).toBeNull();
  });

  test("names the location when it differs, on any day", () => {
    expect(label(school, [sameDay, "Queen Anne Elementary School"])).toBe(
      school,
    );
    expect(label(school, [nextWeek, "Orca K-8 School"])).toBe(school);
  });

  test("gives the time when the location doesn't tell them apart", () => {
    expect(label("City Hall", [sameDay, "City hall"])).toBe("9:30 AM");
    expect(label(null, [sameDay, null])).toBe("9:30 AM");
    expect(label("City Hall", [sameDay, null])).toBe("9:30 AM");
    expect(
      label("City Hall", [sameDay, "City Hall"], [nextWeek, "Library"]),
    ).toBe("9:30 AM");
  });

  test("adds nothing when the date or nothing at all tells them apart", () => {
    expect(label(null, [nextWeek, null])).toBeNull();
    expect(label("City Hall", [nextWeek, "City Hall"])).toBeNull();
    expect(label(null, ["2027-01-09T17:30:00Z", null])).toBeNull();
  });

  test.each([
    "CANCELED",
    "Virtual only",
    "Council meetings will be virtual on November 4-5.",
    "Join via Webex Attendee password: briefing1",
    "Metro Regional Center, Council chamber; https://zoom.us/j/1",
    "2051 Kaen Road #409, Oregon City",
    "City Hall, 22 NE 2nd Avenue",
    "Metro Regional Center\r\nCouncil chamber",
    "TBD",
  ])("doesn't use %j as a location", (location) => {
    expect(label(location, [sameDay, school])).toBe("9:30 AM");
    expect(label(school, [nextWeek, location])).toBeNull();
  });
});

let db: Db;
let dispose: () => Promise<void>;
const council = "body_01m9nvzyrnf25txmv53yycr8b6";
const title = "Quarterly Zoning Hearing";
const ids = {
  first: "meeting_01mazj9dpbfqztrmz4hnq1853g",
  second: "meeting_01mazj9dpbfqztrmz4hnq1853h",
  later: "meeting_01mazj9dpbfqztrmz4hnq1853j",
};

beforeAll(async () => {
  ({ db, dispose } = await createTestDatabase());
  const starts = {
    [ids.first]: "2031-03-03T18:00:00.000Z",
    [ids.second]: "2031-03-04T02:00:00Z",
    // More than two weeks after the others.
    [ids.later]: "2031-03-20T18:00:00.000Z",
  };
  await db
    .insertInto("meeting")
    .values(
      Object.entries(starts).map(([id, start_at]) => ({
        id,
        title,
        status: "scheduled" as const,
        start_at,
        time_zone: "America/Los_Angeles",
      })),
    )
    .execute();
  await db
    .insertInto("meeting_body")
    .values(
      Object.values(ids).map((meeting_id) => ({
        meeting_id,
        body_id: council,
        position: 0,
      })),
    )
    .execute();
});

afterAll(async () => {
  await dispose();
});

describe("in lists", () => {
  const labeled = [`${title} · 10:00 AM`, `${title} · 6:00 PM`, title];

  test("names each the same on its page, in lists and in feeds", async () => {
    const since = "2031-03-01T00:00:00Z";
    const { upcoming } = await listBodyMeetings(db, council, since);
    expect(upcoming.map((m) => m.displayTitle)).toEqual(labeled);
    const feed = await listFeedMeetings(db, council, since);
    expect(feed.map((m) => m.displayTitle)).toEqual(labeled);
    expect(feed[0]).not.toHaveProperty("sameTitle");
    const page = await getMeeting(db, ids.second);
    expect(page).toMatchObject({ title, displayTitle: labeled[1] });
  });

  test("still highlights a labeled title in search", async () => {
    const { groups } = await search(db, { query: "zoning" });
    const heading = groups.find((g) => g.meeting.id === ids.first)?.meeting
      .heading;
    expect(heading).toEqual([
      { text: "Quarterly ", match: false },
      { text: "Zoning", match: true },
      { text: " Hearing", match: false },
      { text: " · 10:00 AM", match: false },
    ]);
  });
});
