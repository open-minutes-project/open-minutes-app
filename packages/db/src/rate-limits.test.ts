import { afterAll, beforeAll, expect, test } from "vitest";

import { takeRateLimit, type Db } from "./index.ts";
import { createTestDatabase, type TestDatabase } from "./testing.ts";

let testDb: TestDatabase;
let db: Db;

beforeAll(async () => {
  testDb = await createTestDatabase();
  ({ db } = testDb);
});

afterAll(async () => {
  await testDb.dispose();
});

test("allows max uses per window, then refuses until it passes", async () => {
  const limit = { windowMs: 60_000, max: 2 };
  const t0 = new Date("2026-12-13T12:00:00Z");
  const t1 = new Date("2026-12-13T12:00:30Z");
  const t2 = new Date("2026-12-13T12:01:01Z");
  expect(await takeRateLimit(db, "k", { ...limit, now: t0 })).toBe(true);
  expect(await takeRateLimit(db, "k", { ...limit, now: t1 })).toBe(true);
  expect(await takeRateLimit(db, "k", { ...limit, now: t1 })).toBe(false);
  expect(await takeRateLimit(db, "k", { ...limit, now: t2 })).toBe(true);
});
