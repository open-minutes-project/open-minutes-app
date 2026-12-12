import { afterAll, beforeAll, describe, expect, test } from "vitest";

import {
  getPerson,
  listCurrentMembers,
  listFieldProvenance,
  recordFieldSet,
  type Db,
} from "./index.ts";
import { createTestDatabase } from "./testing.ts";

let db: Db;
let dispose: () => Promise<void>;

const bcc = "body_01m9nvzyrnf25txmsjrdjbrec4";
const c4 = "body_01m9nvzyrnf25txmswqc4cgag2";
const happyValley = "jurisdiction_01m9nvzyrnf25txmrzxhw4x8wk";
const west = "person_01m9nxjx1xe78vg4k9gv3pc0ya";
const westSeat = "membership_01m9nxjx21enkaaakbbjsvvj5a";

beforeAll(async () => {
  ({ db, dispose } = await createTestDatabase());
});

afterAll(async () => {
  await dispose();
});

describe("listCurrentMembers", () => {
  test("lists the seeded board, chair first", async () => {
    const members = await listCurrentMembers(db, bcc, "2026-12-12");
    expect(members.map((m) => `${m.role} ${m.person.name}`)).toEqual([
      "Chair Craig Roberts",
      "Commissioner Diana Helm",
      "Commissioner Paul Savas",
      "Commissioner Martha Schrader",
      "Commissioner Ben West",
    ]);
  });

  test("leaves out seats that ended or haven't started", async () => {
    await db
      .updateTable("membership")
      .set({ end_date: "2027-01-04" })
      .where("id", "=", westSeat)
      .execute();
    expect(await listCurrentMembers(db, bcc, "2027-01-04")).toHaveLength(5);
    expect(await listCurrentMembers(db, bcc, "2027-01-05")).toHaveLength(4);
    expect(await listCurrentMembers(db, bcc, "1999-01-01")).toHaveLength(5);
  });

  test("records who a member sits on behalf of", async () => {
    await db
      .insertInto("membership")
      .values({
        id: "membership_01m9p0000000000000000000c1",
        person_id: west,
        body_id: c4,
        role: "Member",
        on_behalf_of_id: happyValley,
        start_date: "2025-01",
      })
      .execute();
    const [member] = await listCurrentMembers(db, c4, "2026-12-12");
    expect(member?.onBehalfOf).toEqual({
      id: happyValley,
      name: "City of Happy Valley",
    });
  });
});

describe("getPerson", () => {
  test("lists memberships, open seats first", async () => {
    const person = await getPerson(db, west);
    expect(person?.memberships.map((m) => m.body.name)).toEqual([
      "Clackamas County Coordinating Committee (C4)",
      "Board of County Commissioners",
    ]);
    expect(person?.memberships[1]?.jurisdiction.name).toBe("Clackamas County");
  });

  test("returns undefined for unknown or malformed IDs", async () => {
    expect(
      await getPerson(db, "person_00000000000000000000000000"),
    ).toBeUndefined();
    expect(await getPerson(db, bcc)).toBeUndefined();
  });
});

describe("provenance", () => {
  test("a moderator's correction to a role is recorded and locked", async () => {
    await recordFieldSet(db, {
      recordId: westSeat,
      field: "role",
      setBy: "moderator",
      setterId: "user_1",
    });
    expect(await listFieldProvenance(db, westSeat)).toEqual([
      expect.objectContaining({ field: "role", locked: true }),
    ]);
  });
});
