import type { D1Database } from "@cloudflare/workers-types";
import { sql } from "kysely";
import { afterAll, beforeAll, describe, expect, test } from "vitest";

import { isReadOnly } from "./d1-dialect.ts";
import { createDb } from "./index.ts";
import { createTestDatabase, type TestDatabase } from "./testing.ts";

let testDb: TestDatabase;

beforeAll(async () => {
  testDb = await createTestDatabase();
});

afterAll(async () => {
  await testDb.dispose();
});

/**
 * Wraps a binding to count its round trips: `batch()` calls, and statements
 * run on their own (prepared but not sent in a batch).
 * @param d1 The binding.
 * @returns The wrapped binding and a function reading its counts.
 */
function counting(d1: D1Database) {
  let prepared = 0;
  const batchSizes: number[] = [];
  const wrapped = new Proxy(d1, {
    get(target, property) {
      const value: unknown = Reflect.get(target, property);
      if (typeof value !== "function") return value;
      if (property === "batch") {
        return (statements: Parameters<D1Database["batch"]>[0]) => {
          batchSizes.push(statements.length);
          return target.batch(statements);
        };
      }
      if (property === "prepare") {
        return (query: string) => {
          prepared += 1;
          return target.prepare(query);
        };
      }
      return value.bind(target);
    },
  });
  const calls = () => {
    const batched = batchSizes.reduce((sum, n) => sum + n, 0);
    return { batch: batchSizes.length, single: prepared - batched, batchSizes };
  };
  return { d1: wrapped, calls };
}

describe("isReadOnly", () => {
  test.each([
    ["select 1", true],
    ['  SELECT "id" from "body"', true],
    ["with t as (select 1) select * from t", true],
    ["with t as (select 1) insert into x select * from t", false],
    ['insert into "body" ("id") values (?)', false],
    ['update "body" set "name" = ?', false],
    ["PRAGMA table_info(body)", false],
  ])("%s", (query, expected) => {
    expect(isReadOnly(query)).toBe(expected);
  });
});

describe("d1Dialect reads", () => {
  test("reads awaited together go to D1 as one batch", async () => {
    const { d1, calls } = counting(testDb.d1);
    const db = createDb(d1);
    const [a, b, c] = await Promise.all([
      sql<{ n: number }>`select 1 as n`.execute(db),
      sql<{ n: number }>`select 2 as n`.execute(db),
      db.selectFrom("body").select("id").where("id", "=", "none").execute(),
    ]);
    expect(a.rows).toEqual([{ n: 1 }]);
    expect(b.rows).toEqual([{ n: 2 }]);
    expect(c).toEqual([]);
    expect(calls()).toEqual({ batch: 1, single: 0, batchSizes: [3] });
  });

  test("a lone read runs on its own", async () => {
    const { d1, calls } = counting(testDb.d1);
    const result = await sql<{ n: number }>`select 7 as n`.execute(
      createDb(d1),
    );
    expect(result.rows).toEqual([{ n: 7 }]);
    expect(calls()).toEqual({ batch: 0, single: 1, batchSizes: [] });
  });
});

describe("d1Dialect writes and errors", () => {
  test("writes are never batched", async () => {
    const { d1, calls } = counting(testDb.d1);
    const db = createDb(d1);
    await Promise.all([
      db
        .insertInto("app_meta")
        .values({ key: "batch_test", value: "1" })
        .execute(),
      sql`select 1`.execute(db),
    ]);
    expect(calls()).toEqual({ batch: 0, single: 2, batchSizes: [] });
    await db.deleteFrom("app_meta").where("key", "=", "batch_test").execute();
  });

  test("a failing read fails alone", async () => {
    const db = createDb(testDb.d1);
    const [good, bad] = await Promise.allSettled([
      sql<{ n: number }>`select 1 as n`.execute(db),
      sql`select * from no_such_table`.execute(db),
    ]);
    expect(good).toMatchObject({
      status: "fulfilled",
      value: { rows: [{ n: 1 }] },
    });
    expect(bad.status).toBe("rejected");
  });
});
