import { afterAll, beforeAll, expect, test } from "vitest";

import { listFieldProvenance, recordFieldSet, type Db } from "./index.ts";
import { createTestDatabase } from "./testing.ts";

let db: Db;
let dispose: () => Promise<void>;

const bcc = "body_01m9nvzyrnf25txmsjrdjbrec4";

beforeAll(async () => {
  ({ db, dispose } = await createTestDatabase());
});

afterAll(async () => {
  await dispose();
});

test("a record with no exceptions has no provenance rows", async () => {
  expect(await listFieldProvenance(db, bcc)).toEqual([]);
});

test("a plugin write is recorded unlocked", async () => {
  await recordFieldSet(db, {
    recordId: bcc,
    field: "url",
    setBy: "plugin",
    setterId: "source_01m9p00000000000000000000s",
  });
  expect(await listFieldProvenance(db, bcc)).toEqual([
    expect.objectContaining({ field: "url", setBy: "plugin", locked: false }),
  ]);
});

test("a human edit locks the field and clears pending values", async () => {
  await db
    .updateTable("field_provenance")
    .set({ pending_value: JSON.stringify("https://example.org") })
    .where("record_id", "=", bcc)
    .execute();
  await recordFieldSet(db, {
    recordId: bcc,
    field: "url",
    setBy: "moderator",
    setterId: "user_1",
  });
  expect(await listFieldProvenance(db, bcc)).toEqual([
    expect.objectContaining({
      field: "url",
      setBy: "moderator",
      setterId: "user_1",
      locked: true,
      pendingValue: null,
    }),
  ]);
});
