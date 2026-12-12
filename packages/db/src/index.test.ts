import { afterAll, beforeAll, describe, expect, test } from "vitest";

import { getMeta, type Db } from "./index.ts";
import { createTestDb } from "./testing.ts";

let db: Db;
let dispose: () => Promise<void>;

beforeAll(async () => {
  ({ db, dispose } = await createTestDb());
});

afterAll(async () => {
  await dispose();
});

describe("getMeta", () => {
  test("reads the site name seeded by the first migration", async () => {
    expect(await getMeta(db, "site_name")).toBe("Public Meetings");
  });

  test("returns undefined for a missing key", async () => {
    expect(await getMeta(db, "missing")).toBeUndefined();
  });
});
