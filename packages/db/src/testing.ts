import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";

import type { D1Database } from "@cloudflare/workers-types";
import { getPlatformProxy } from "wrangler";

import { createDb, type Db } from "./index.ts";

interface Env {
  DB: D1Database;
}

/** An in-memory D1 with every migration applied, for unit tests. */
export interface TestDatabase {
  /** The raw D1 binding. */
  d1: D1Database;
  /** A typed Kysely instance over `d1`. */
  db: Db;
  /** Shuts down the local workerd that backs `d1`. */
  dispose: () => Promise<void>;
}

const packageDir = join(import.meta.dirname, "..");
const migrationsDir = join(packageDir, "migrations");

/**
 * Starts an in-memory D1 through wrangler and applies every migration in
 * `migrations/`, in order. Call `dispose()` in `afterAll`.
 * @returns The database and a way to shut it down.
 */
export async function createTestDatabase(): Promise<TestDatabase> {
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
  return { d1, db: createDb(d1), dispose: () => proxy.dispose() };
}

/**
 * Splits a migration file into statements. Handles plain DDL, inserts and
 * triggers (whose bodies hold their own `;` up to `END`); not string
 * literals containing `;`.
 * @param sql The contents of a migration file.
 * @returns Each statement, without comments.
 */
export function splitStatements(sql: string): string[] {
  const statements: string[] = [];
  let current = "";
  const parts = sql
    .split("\n")
    .filter((line) => !line.trimStart().startsWith("--"))
    .join("\n")
    .split(";");
  for (const part of parts) {
    current = current ? `${current};${part}` : part;
    const inTrigger =
      /^\s*CREATE\s+TRIGGER\b/iu.test(current) && !/\bEND\s*$/iu.test(current);
    if (!inTrigger) {
      if (current.trim()) statements.push(current.trim());
      current = "";
    }
  }
  return statements;
}
