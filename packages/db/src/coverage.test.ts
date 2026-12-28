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
  test("applies Oregon's rules to a body with a legal basis", async () => {
    const coverage = await getBodyCoverage(db, bcc, "2026-12-12T00:00:00Z");
    expect(coverage?.hasLegalBasis).toBe(true);
    expect(coverage?.rules.map((r) => r.citation)).toEqual([
      "ORS 192.640",
      "ORS 192.650",
    ]);
  });

  test("shows the seeded meeting's packet as the one gap", async () => {
    const coverage = await getBodyCoverage(db, bcc, "2026-12-12T00:00:00Z");
    const row = coverage?.meetings.find((m) => m.id === seeded);
    expect(row?.cells).toMatchObject({
      agenda: { state: "present" },
      packet: { state: "missing", level: "expected" },
      minutes: { state: "present" },
      recording: { state: "present" },
    });
    expect(coverage?.summary.packet.percent).toBe(0);
    expect(coverage?.summary.agenda.percent).toBe(100);
  });
});

describe("getBodyCoverage rules", () => {
  test("adds the video rule for a school board", async () => {
    const ncsd = await db
      .selectFrom("body as b")
      .innerJoin("jurisdiction as j", "j.id", "b.jurisdiction_id")
      .select("b.id")
      .where("j.classification", "=", "school_district")
      .executeTakeFirstOrThrow();
    const coverage = await getBodyCoverage(db, ncsd.id);
    expect(coverage?.rules.map((r) => r.citation)).toContain("ORS 192.655");
  });

  test("applies only defaults to a body with no legal basis", async () => {
    await db
      .deleteFrom("body_legal_basis")
      .where("body_id", "=", bcc)
      .execute();
    const coverage = await getBodyCoverage(db, bcc, "2026-12-12T00:00:00Z");
    expect(coverage?.hasLegalBasis).toBe(false);
    expect(coverage?.rules).toEqual([]);
  });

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
