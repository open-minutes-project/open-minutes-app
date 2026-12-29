import { afterAll, beforeAll, describe, expect, test } from "vitest";

import {
  getLatestMeeting,
  getMeeting,
  listBodyMeetings,
  listPastMeetingMonths,
  listPastMeetingsInMonth,
  localDate,
  type Db,
} from "./index.ts";
import { createTestDatabase } from "./testing.ts";

let db: Db;
let dispose: () => Promise<void>;

const bcc = "body_01m9nvzyrnf25txmsjrdjbrec4";
const hacc = "body_01m9nvzyrnf25txmtaj79548ze";
const council = "body_01m9nvzyrnf25txmv53yycr8b6";
const seeded = "meeting_01m9nx1hnafqv8dves3c34zq0m";

beforeAll(async () => {
  ({ db, dispose } = await createTestDatabase());
});

afterAll(async () => {
  await dispose();
});

describe("seeded meeting", () => {
  test("is one meeting of three bodies, convening body first", async () => {
    const meeting = await getMeeting(db, seeded);
    expect(meeting?.status).toBe("held");
    expect(meeting?.timeZone).toBe("America/Los_Angeles");
    expect(meeting?.bodies.map((b) => b.name)).toEqual([
      "Board of County Commissioners",
      "Housing Authority Board of Commissioners",
      "WES Board of Directors",
    ]);
  });

  test("tags joint-session items with the acting body", async () => {
    const meeting = await getMeeting(db, seeded);
    const item = meeting?.agendaItems.find((i) => i.number === "II.A");
    expect(item?.body).toEqual({
      id: hacc,
      name: "Housing Authority Board of Commissioners",
    });
    expect(
      meeting?.agendaItems.find((i) => i.id === item?.parentId)?.title,
    ).toBe("HOUSING AUTHORITY CONSENT AGENDA");
  });

  test("links items with a file number to a matter", async () => {
    const meeting = await getMeeting(db, seeded);
    const matters = meeting!.agendaItems
      .filter((i) => i.matter !== null)
      .map((i) => i.matter!.title);
    expect(matters).toEqual([
      "Zone change, File No. Z0155-26",
      "Ordinance ZDO-294: Comprehensive Plan and Zoning and Development Ordinance amendments",
    ]);
  });

  test("has agenda, draft minutes, video and attachments", async () => {
    const { artifacts } = (await getMeeting(db, seeded))!;
    const minutes = artifacts.find((a) => a.type === "minutes");
    expect(minutes?.versions[0]?.stage).toBe("draft");
    expect(new Set(artifacts.map((a) => a.type))).toEqual(
      new Set(["agenda", "minutes", "video", "attachment"]),
    );
    expect(artifacts.filter((a) => a.agendaItemId)).toHaveLength(19);
  });
});

describe("listBodyMeetings", () => {
  test("splits a joint meeting into each body's past or upcoming", async () => {
    const before = await listBodyMeetings(db, hacc, "2026-12-01T00:00:00Z");
    expect(before.upcoming.map((m) => m.id)).toEqual([seeded]);
    expect(before.past).toEqual([]);
    const after = await listBodyMeetings(db, bcc, "2026-12-12T00:00:00Z");
    expect(after.past[0]).toMatchObject({
      id: seeded,
      closed: false,
      artifactTypes: ["agenda", "attachment", "minutes", "video"],
    });
  });

  test("returns nothing for a body with no meetings", async () => {
    expect(await listBodyMeetings(db, council)).toEqual({
      upcoming: [],
      past: [],
    });
  });
});

// A meeting added below.
const month = (n: string) => `meeting_7${n}`;

// Four meetings around January 2027.
async function addJanuaryMeetings() {
  // 6 PM on December 31 in Oregon is already January in UTC.
  const rows = [
    ["1", "2027-01-01T02:00:00Z", "held"],
    ["2", "2027-01-12T18:00:00Z", "held"],
    ["3", "2027-01-19T18:00:00Z", "cancelled"],
    ["4", "2027-01-26T18:00:00Z", "rescheduled"],
  ] as const;
  await db
    .insertInto("meeting")
    .values(
      rows.map(([n, start, status]) => ({
        id: month(n),
        title: "Business Meeting",
        status,
        start_at: start,
        time_zone: "America/Los_Angeles",
      })),
    )
    .execute();
  await db
    .insertInto("meeting_body")
    .values(
      rows.map(([n]) => ({
        meeting_id: month(n),
        body_id: bcc,
        position: 0,
      })),
    )
    .execute();
}

describe("past meetings by month", () => {
  const now = "2027-02-01T00:00:00Z";
  beforeAll(async () => {
    await addJanuaryMeetings();
  });

  test("counts months by the meeting's local date", async () => {
    expect(await listPastMeetingMonths(db, bcc, now)).toEqual([
      { year: 2027, month: 1, count: 3 },
      { year: 2026, month: 12, count: 2 },
    ]);
    expect(await listPastMeetingMonths(db, council, now)).toEqual([]);
  });

  test("lists one month's meetings, latest first", async () => {
    const december = { year: 2026, month: 12 };
    const found = await listPastMeetingsInMonth(db, bcc, december, now);
    expect(found.map((m) => m.id)).toEqual([month("1"), seeded]);
    expect(
      await listPastMeetingsInMonth(db, bcc, { year: 2026, month: 2 }, now),
    ).toEqual([]);
  });

  test("the latest meeting passes over ones that didn't go ahead", async () => {
    expect((await getLatestMeeting(db, bcc, now))?.id).toBe(month("2"));
    expect(await getLatestMeeting(db, council, now)).toBeNull();
  });
});

describe("getMeeting", () => {
  test("returns undefined for unknown or malformed IDs", async () => {
    expect(
      await getMeeting(db, "meeting_00000000000000000000000000"),
    ).toBeUndefined();
    expect(await getMeeting(db, bcc)).toBeUndefined();
  });
});

describe("localDate", () => {
  test("uses the meeting's time zone, not UTC", () => {
    expect(localDate("2026-12-04T03:00:00Z", "America/Los_Angeles")).toBe(
      "2026-12-03",
    );
    expect(localDate("2026-12-04T03:00:00Z", "UTC")).toBe("2026-12-04");
  });
});
