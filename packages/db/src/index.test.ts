import { afterAll, beforeAll, describe, expect, test } from "vitest";

import type { Db } from "./index.ts";
import { getMeta } from "./index.ts";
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

describe("getMeta", () => {
  test("reads the site name seeded by the first migration", async () => {
    expect(await getMeta(db, "site_name")).toBe("Open Minutes Project");
  });

  test("returns undefined for a missing key", async () => {
    expect(await getMeta(db, "missing")).toBeUndefined();
  });
});
