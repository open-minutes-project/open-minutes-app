import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";

import type { D1Database } from "@cloudflare/workers-types";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { getPlatformProxy } from "wrangler";

import { createDb, getMeta, type Db } from "./index.ts";

interface Env {
  DB: D1Database;
}

const packageDir = join(import.meta.dirname, "..");
const migrationsDir = join(packageDir, "migrations");

let proxy: Awaited<ReturnType<typeof getPlatformProxy<Env>>>;
let db: Db;

beforeAll(async () => {
  proxy = await getPlatformProxy<Env>({
    configPath: join(packageDir, "wrangler.test.jsonc"),
    persist: false,
  });
  const d1 = proxy.env.DB;
  const files = (await readdir(migrationsDir))
    .filter((f) => f.endsWith(".sql"))
    .toSorted();
  const sources = await Promise.all(
    files.map((file) => readFile(join(migrationsDir, file), "utf8")),
  );
  // Apply every migration in order, one statement at a time.
  await d1.batch(
    sources
      .flatMap((source) => splitStatements(source))
      .map((sql) => d1.prepare(sql)),
  );
  db = createDb(d1);
});

afterAll(async () => {
  await proxy.dispose();
});

describe("getMeta", () => {
  test("reads the site name seeded by the first migration", async () => {
    expect(await getMeta(db, "site_name")).toBe("Public Meetings");
  });

  test("returns undefined for a missing key", async () => {
    expect(await getMeta(db, "missing")).toBeUndefined();
  });
});

/**
 * Splits a migration file into statements. Good enough for plain DDL and
 * inserts; not for triggers or string literals containing `;`.
 * @param sql The contents of a migration file.
 * @returns Each statement, without comments.
 */
function splitStatements(sql: string): string[] {
  return sql
    .split("\n")
    .filter((line) => !line.trimStart().startsWith("--"))
    .join("\n")
    .split(";")
    .map((s) => s.trim())
    .filter(Boolean);
}
