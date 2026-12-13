import { afterAll, beforeAll, describe, expect, test } from "vitest";

import {
  getMeeting,
  listBodyMeetings,
  listPastMeetingsInYear,
  listPastMeetingYears,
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

describe("past meetings by year", () => {
  test("counts years by the meeting's local date", async () => {
    expect(await listPastMeetingYears(db, bcc, "2026-12-12T00:00:00Z")).toEqual(
      [{ year: 2026, count: 1 }],
    );
    expect(await listPastMeetingYears(db, council)).toEqual([]);
  });

  test("lists one year's meetings", async () => {
    const in2026 = await listPastMeetingsInYear(
      db,
      bcc,
      2026,
      "2026-12-12T00:00:00Z",
    );
    expect(in2026.map((m) => m.id)).toEqual([seeded]);
    expect(
      await listPastMeetingsInYear(db, bcc, 2025, "2026-12-12T00:00:00Z"),
    ).toEqual([]);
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
