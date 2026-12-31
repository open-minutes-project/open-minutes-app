/**
 * Helpers for scripts that run `cf`, the Cloudflare CLI that is replacing
 * Wrangler here (issue #107).
 */
import { execFileSync } from "node:child_process";
import { join, resolve } from "node:path";

import { LOCAL_DATABASE_ID } from "../../workers/local-database.ts";
import { ingestDir } from "./wrangler.ts";

/** The web app's Worker: its `cloudflare.config.ts` and all local data. */
export const cfWebDir = join(ingestDir, "..", "web");

/** The folders with a `cloudflare.config.ts`, one for each Worker. */
export const cfDirs = [cfWebDir, ingestDir];

/**
 * Builds a Worker with `cf` and checks it as a deploy would. Sends nothing.
 * @param dir One of `cfDirs`.
 */
export function rehearseWithCf(dir: string): void {
  execFileSync("pnpm", ["exec", "cf", "deploy", "--dry-run"], {
    cwd: dir,
    stdio: ["ignore", "inherit", "inherit"],
  });
}

/**
 * Runs a SQL file on the local database. Not for big files: `cf` has no bulk
 * import, so `directory.ts` loads the directory with Wrangler.
 * @param file Path of the file.
 */
export function runLocalSql(file: string): void {
  cfLocal([`--sql:file=${resolve(file)}`]);
}

/**
 * Reads rows from the local database.
 * @param sql A SELECT.
 * @returns The rows, each a list of values.
 */
export function queryLocal(sql: string): unknown[][] {
  const [first] = JSON.parse(cfLocal(["--sql", sql])) as {
    results: { rows: unknown[][] };
  }[];
  return first?.results.rows ?? [];
}

/**
 * Runs `cf d1 raw` on the local database, throwing if the SQL fails.
 * @param args The SQL to run.
 * @returns What it printed.
 */
function cfLocal(args: string[]): string {
  return execFileSync(
    "pnpm",
    ["exec", "cf", "d1", "raw", LOCAL_DATABASE_ID, "--local", ...args],
    {
      cwd: cfWebDir,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "inherit"],
    },
  );
}
