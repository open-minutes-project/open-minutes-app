/**
 * Helpers for scripts that run `cf`, the Cloudflare CLI, on the two Workers'
 * folders and the local database. `account.ts` has those for what's live.
 */
import { execFileSync } from "node:child_process";
import { join, resolve } from "node:path";

import { LOCAL_DATABASE_ID } from "../../workers/deploy-settings.ts";

const workers = join(import.meta.dirname, "..", "..", "workers");

/** The web app's Worker: its `cloudflare.config.ts` and all local data. */
export const cfWebDir = join(workers, "web");

/** The ingest Worker: its `cloudflare.config.ts` and its code. */
export const cfIngestDir = join(workers, "ingest");

/** The migrations, for `cf d1 migrations`. */
export const migrationsDir = join(
  workers,
  "..",
  "packages",
  "db",
  "migrations",
);

/**
 * Runs `cf`, from `workers/web` unless `cwd` says otherwise.
 * @param args Arguments for `cf`.
 * @param options `capture` returns stdout instead of printing it, and throws
 *   what `cf` says when it fails; `cwd` is the Worker's directory; `env` adds
 *   variables.
 * @returns Captured stdout, or an empty string.
 */
export function cf(
  args: string[],
  options: {
    capture?: boolean;
    cwd?: string;
    env?: Record<string, string>;
  } = {},
): string {
  try {
    const stream = options.capture ? "pipe" : "inherit";
    const output = execFileSync("pnpm", ["exec", "cf", ...args], {
      cwd: options.cwd ?? cfWebDir,
      encoding: "utf8",
      env: { ...process.env, ...options.env },
      stdio: ["ignore", stream, stream],
    });
    return output ?? "";
  } catch (error) {
    if (options.capture && error instanceof Error && "stderr" in error) {
      const stderr = String(error.stderr).trim();
      if (stderr) throw new Error(stderr, { cause: error });
    }
    throw error;
  }
}

/** A result of `cf d1 raw`. */
interface RawResult {
  results: { columns: string[]; rows: unknown[][] };
}

/**
 * Reads rows from a database.
 * @param id Its ID.
 * @param sql A SELECT.
 * @param flags `--local` for the one on this computer.
 * @returns The rows.
 */
export function queryRows<Row>(
  id: string,
  sql: string,
  flags: string[] = [],
): Row[] {
  const args = ["d1", "raw", id, ...flags, "--sql", sql];
  const [first] = JSON.parse(cf(args, { capture: true })) as RawResult[];
  const { columns, rows } = first?.results ?? { columns: [], rows: [] };
  return rows.map(
    (row) =>
      Object.fromEntries(columns.map((name, i) => [name, row[i]])) as Row,
  );
}

/**
 * Runs a SQL file on a database. Not for big files: `cf` has no bulk import, so
 * `directory.ts` loads the directory with Wrangler.
 * @param id The database's ID.
 * @param file Path of the file.
 * @param flags `--local` for the one on this computer.
 */
export function runSql(id: string, file: string, flags: string[] = []): void {
  cf(["d1", "raw", id, ...flags, `--sql:file=${resolve(file)}`], {
    capture: true,
  });
}

/**
 * Runs a SQL file on the local database.
 * @param file Path of the file.
 */
export function runLocalSql(file: string): void {
  runSql(LOCAL_DATABASE_ID, file, ["--local"]);
}
