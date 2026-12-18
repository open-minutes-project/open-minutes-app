import { afterAll, beforeAll, expect, test } from "vitest";

import { getArchiveSummary, getContentCounts, type Db } from "./index.ts";
import { createTestDatabase, type TestDatabase } from "./testing.ts";

let testDb: TestDatabase;
let db: Db;
const now = "2026-12-18T12:00:00.000Z";

beforeAll(async () => {
  testDb = await createTestDatabase();
  ({ db } = testDb);
  await db.deleteFrom("link_check").execute();
  await db
    .insertInto("link_check")
    .values([
      {
        url: "https://example.org/a",
        archive_url: "https://web.archive.org/a",
      },
      { url: "https://example.org/b", archive_requested_at: now },
      {
        url: "https://example.org/c",
        archive_requested_at: now,
        archive_save_error: "Too many requests",
      },
      { url: "https://example.org/d" },
    ])
    .execute();
});

afterAll(async () => {
  await testDb.dispose();
});

test("counts the Internet Archive backlog", async () => {
  expect(await getArchiveSummary(db)).toEqual({
    links: 4,
    archived: 1,
    backlog: 3,
    savesWaiting: 2,
    saveErrors: 1,
  });
});

test("counts the site's content", async () => {
  const counts = await getContentCounts(db);
  const places = await db
    .selectFrom("jurisdiction")
    .select((eb) => eb.fn.countAll<number>().as("n"))
    .executeTakeFirstOrThrow();
  expect(counts.places).toBe(Number(places.n));
  expect(counts.bodies).toBeGreaterThan(0);
  expect(Object.keys(counts)).toEqual([
    "places",
    "bodies",
    "meetings",
    "people",
    "press",
  ]);
});
