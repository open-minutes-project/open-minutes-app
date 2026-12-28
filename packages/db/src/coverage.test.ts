import { afterAll, beforeAll, describe, expect, test } from "vitest";

import { getBodyCoverage, localDate, type Db } from "./index.ts";
import { createTestDatabase } from "./testing.ts";

let db: Db;
let dispose: () => Promise<void>;

const bcc = "body_01m9nvzyrnf25txmsjrdjbrec4";
const seeded = "meeting_01m9nx1hnafqv8dves3c34zq0m";

beforeAll(async () => {
  ({ db, dispose } = await createTestDatabase());
});

afterAll(async () => {
  await dispose();
});

describe("getBodyCoverage", () => {
  test("shows the seeded meeting's packet as the one gap", async () => {
    const coverage = await getBodyCoverage(db, bcc, "2026-12-12T00:00:00Z");
    const row = coverage?.meetings.find((m) => m.id === seeded);
    expect(row?.cells).toMatchObject({
      agenda: { state: "present" },
      packet: { state: "missing" },
      minutes: { state: "present" },
      recording: { state: "present" },
    });
    expect(coverage?.summary.packet.percent).toBe(0);
    expect(coverage?.summary.agenda.percent).toBe(100);
  });
});

describe("getBodyCoverage scope", () => {
  test("keeps to one local year when asked", async () => {
    const now = "2026-12-12T00:00:00Z";
    const all = await getBodyCoverage(db, bcc, now);
    const year = await getBodyCoverage(db, bcc, now, 2026);
    expect(year?.meetings.length).toBeGreaterThan(0);
    expect(year?.meetings).toEqual(
      all?.meetings.filter(
        (m) => localDate(m.startAt, m.timeZone).slice(0, 4) === "2026",
      ),
    );
    const none = await getBodyCoverage(db, bcc, now, 1999);
    expect(none?.meetings).toEqual([]);
  });

  test("is undefined for an unknown or malformed ID", async () => {
    expect(await getBodyCoverage(db, "nobody")).toBeUndefined();
    expect(
      await getBodyCoverage(db, "body_00000000000000000000000000"),
    ).toBeUndefined();
  });
});
