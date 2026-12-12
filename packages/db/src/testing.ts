/**
 * Test helper: a local in-memory D1 with every migration applied. Only test
 * files import this.
 */
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";

import type { D1Database } from "@cloudflare/workers-types";
import { getPlatformProxy } from "wrangler";

import { createDb, type Db } from "./index.ts";

interface Env {
  DB: D1Database;
}

const packageDir = join(import.meta.dirname, "..");
const migrationsDir = join(packageDir, "migrations");

/**
 * Starts a fresh in-memory D1 and applies every migration in order.
 * @returns The typed database and a function that shuts the D1 down.
 */
export async function createTestDb(): Promise<{
  db: Db;
  dispose: () => Promise<void>;
}> {
  const proxy = await getPlatformProxy<Env>({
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
  return { db: createDb(d1), dispose: () => proxy.dispose() };
}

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
