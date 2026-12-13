import { afterAll, beforeAll, describe, expect, test } from "vitest";

import { getNavContext, type Db } from "./index.ts";
import { createTestDatabase } from "./testing.ts";

let db: Db;
let dispose: () => Promise<void>;

const county = "jurisdiction_01m9nvzyrmf25txmqrqmgdywqe";
const bcc = "body_01m9nvzyrnf25txmsjrdjbrec4";
const c4Metro = "body_01m9nvzyrnf25txmt2sdg2fxjy";
const meeting = "meeting_01m9nx1hnafqv8dves3c34zq0m";

beforeAll(async () => {
  ({ db, dispose } = await createTestDatabase());
});

afterAll(async () => {
  await dispose();
});

describe("getNavContext", () => {
  test("lists a jurisdiction's top-level bodies and counts them all", async () => {
    const nav = await getNavContext(db, { kind: "jurisdiction", id: county });
    expect(nav?.jurisdiction.name).toBe("Clackamas County");
    expect(nav?.bodyId).toBeNull();
    expect(nav?.bodies.map((b) => b.name)).toEqual([
      "Board of County Commissioners",
      "Clackamas County Coordinating Committee (C4)",
    ]);
    expect(nav?.total).toBe(3);
  });

  test("keeps the current body listed past the limit", async () => {
    const nav = await getNavContext(db, { kind: "body", id: c4Metro }, 1);
    expect(nav?.bodyId).toBe(c4Metro);
    expect(nav?.bodies.map((b) => b.name)).toEqual([
      "Board of County Commissioners",
      "C4 Metro Subcommittee",
    ]);
  });

  test("places a meeting with the body that convened it", async () => {
    const nav = await getNavContext(db, { kind: "meeting", id: meeting });
    expect(nav?.bodyId).toBe(bcc);
    expect(nav?.jurisdiction.id).toBe(county);
    // 10:00 am PST on 3 December, so the same date locally and in UTC.
    expect(nav?.meeting).toEqual({ id: meeting, date: "2026-12-03" });
  });

  test("has no meeting outside a meeting page", async () => {
    const nav = await getNavContext(db, { kind: "body", id: bcc });
    expect(nav?.meeting).toBeNull();
  });

  test("returns undefined for unknown or mistyped IDs", async () => {
    expect(
      await getNavContext(db, { kind: "body", id: county }),
    ).toBeUndefined();
    expect(
      await getNavContext(db, {
        kind: "meeting",
        id: "meeting_00000000000000000000000000",
      }),
    ).toBeUndefined();
  });
});
