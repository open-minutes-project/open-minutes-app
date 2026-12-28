import { afterAll, beforeAll, describe, expect, test } from "vitest";

import { listFeedMeetings, listFeedNews, type Db } from "./index.ts";
import { createTestDatabase } from "./testing.ts";

let db: Db;
let dispose: () => Promise<void>;

const bcc = "body_01m9nvzyrnf25txmsjrdjbrec4";
const hacc = "body_01m9nvzyrnf25txmtaj79548ze";
const seeded = "meeting_01m9nx1hnafqv8dves3c34zq0m";

beforeAll(async () => {
  ({ db, dispose } = await createTestDatabase());
});

afterAll(async () => {
  await dispose();
});

describe("listFeedMeetings", () => {
  test("includes joint meetings with every body, convening body first", async () => {
    const meetings = await listFeedMeetings(db, hacc, "2026-01-01T00:00:00Z");
    expect(meetings).toHaveLength(1);
    expect(meetings[0]).toMatchObject({
      id: seeded,
      status: "held",
      timeZone: "America/Los_Angeles",
      closed: false,
      rescheduledTo: null,
      bodies: [
        { name: "Board of County Commissioners", place: "Clackamas County" },
        {
          name: "Housing Authority Board of Commissioners",
          place: "Housing Authority of Clackamas County",
        },
        { name: "WES Board of Directors", place: "Water Environment Services" },
      ],
    });
  });

  test("leaves out meetings before the cutoff", async () => {
    expect(await listFeedMeetings(db, bcc, "2026-12-04T00:00:00Z")).toEqual([]);
  });
});

describe("listFeedMeetings reschedules", () => {
  test("links a rescheduled meeting to its replacement", async () => {
    await db
      .insertInto("meeting")
      .values([
        {
          id: "meeting_01m9pa0000000000000000000b",
          title: "Policy Session",
          status: "scheduled",
          start_at: "2027-01-14T18:00:00Z",
          time_zone: "America/Los_Angeles",
        },
        {
          id: "meeting_01m9pa0000000000000000000a",
          title: "Policy Session",
          status: "rescheduled",
          rescheduled_to_id: "meeting_01m9pa0000000000000000000b",
          start_at: "2027-01-07T18:00:00Z",
          time_zone: "America/Los_Angeles",
        },
      ])
      .execute();
    await db
      .insertInto("meeting_body")
      .values([
        { meeting_id: "meeting_01m9pa0000000000000000000a", body_id: bcc },
        { meeting_id: "meeting_01m9pa0000000000000000000b", body_id: bcc },
      ])
      .execute();
    const meetings = await listFeedMeetings(db, bcc, "2027-01-01T00:00:00Z");
    expect(meetings.map((m) => [m.status, m.rescheduledTo?.startAt])).toEqual([
      ["rescheduled", "2027-01-14T18:00:00Z"],
      ["scheduled", undefined],
    ]);
  });
});

describe("listFeedNews", () => {
  test("lists meeting-level artifacts but not item attachments", async () => {
    const { meetings, artifacts } = await listFeedNews(db, hacc);
    expect(meetings.map((m) => m.id)).toEqual([seeded]);
    expect(new Set(artifacts.map((a) => a.type))).toEqual(
      new Set(["agenda", "minutes", "video"]),
    );
    expect(artifacts[0]?.meeting).toMatchObject({
      id: seeded,
      title: "Business Meeting",
    });
  });
});
