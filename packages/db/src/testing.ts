import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";

import type { D1Database } from "@cloudflare/workers-types";
import { getPlatformProxy } from "wrangler";

import { createDb, type Db } from "./index.ts";
import { D1_MAX_PARAMETERS } from "./limits.ts";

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
  const limited = withParameterLimit(d1);
  return { d1: limited, db: createDb(limited), dispose: () => proxy.dispose() };
}

/**
 * Makes a local D1 refuse statements with more bound parameters than D1 in
 * production accepts. Local SQLite allows thousands, so without this a bulk
 * insert or a long `IN (...)` list passes tests and fails in production
 * with "too many SQL variables".
 * @param d1 The local D1 binding.
 * @returns The same binding, with `prepare` checking the limit.
 */
export function withParameterLimit(d1: D1Database): D1Database {
  return new Proxy(d1, {
    get(target, property) {
      const value: unknown = Reflect.get(target, property);
      if (typeof value !== "function") return value;
      if (property !== "prepare") return value.bind(target);
      return (query: string) => {
        const count = countParameters(query);
        if (count > D1_MAX_PARAMETERS) {
          throw new Error(
            `D1_ERROR: too many SQL variables: ${count} bound parameters, D1 allows ${D1_MAX_PARAMETERS}`,
          );
        }
        return target.prepare(query);
      };
    },
  });
}

/**
 * Counts `?` placeholders outside string literals and quoted names.
 * @param query The SQL.
 * @returns How many parameters it binds.
 */
export function countParameters(query: string): number {
  let count = 0;
  let quote: string | null = null;
  for (const char of query) {
    if (quote) {
      if (char === quote) quote = null;
    } else if (char === "'" || char === '"' || char === "`") {
      quote = char;
    } else if (char === "?") {
      count += 1;
    }
  }
  return count;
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
