/**
 * Helpers for scripts that run wrangler against the web app's Worker and D1
 * database, locally or in the Cloudflare account.
 */
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

interface D1Binding {
  binding: string;
  database_name: string;
  database_id?: string;
}

interface D1ListEntry {
  name: string;
  uuid: string;
}

export const webDir = join(import.meta.dirname, "..", "..", "apps", "web");

/** Config written by `writeDeployConfig`, relative to `webDir`. Gitignored. */
export const deployConfig = "wrangler.deploy.json";

/**
 * Runs wrangler from `apps/web`.
 * @param args Arguments for wrangler.
 * @param options `capture` returns stdout instead of printing it; `input`
 *   is written to stdin.
 * @returns Captured stdout, or an empty string.
 */
export function wrangler(
  args: string[],
  options: { capture?: boolean; input?: string } = {},
): string {
  const output = execFileSync("pnpm", ["exec", "wrangler", ...args], {
    cwd: webDir,
    encoding: "utf8",
    // Keeps wrangler's banner out of captured `--json` output.
    env: { ...process.env, WRANGLER_HIDE_BANNER: "true" },
    ...(options.input === undefined ? {} : { input: options.input }),
    stdio: [
      options.input === undefined ? "ignore" : "pipe",
      options.capture ? "pipe" : "inherit",
      "inherit",
    ],
  });
  return output ?? "";
}

/**
 * Looks up a D1 database in the account by name.
 * @param name The database name.
 * @returns Its ID, or `undefined` if there is none.
 */
function findDatabaseId(name: string): string | undefined {
  const list = JSON.parse(
    wrangler(["d1", "list", "--json"], { capture: true }),
  ) as D1ListEntry[] | undefined;
  return list?.find((db) => db.name === name)?.uuid;
}

/**
 * Parses wrangler's JSONC, which only uses whole-line `//` comments and
 * trailing commas.
 * @param text The contents of a `wrangler.jsonc` file.
 * @returns The parsed config.
 */
function parseJsonc(text: string): Record<string, unknown> {
  const json = text
    .split("\n")
    .filter((line) => !line.trimStart().startsWith("//"))
    .join("\n")
    .replaceAll(/,(\s*[}\]])/gu, "$1");
  return JSON.parse(json) as Record<string, unknown>;
}

/**
 * Writes `wrangler.deploy.json`: `apps/web/wrangler.jsonc` with each D1
 * database's ID filled in, looked up by name, so IDs never have to be copied
 * into the repo.
 * @param create Create a database that doesn't exist yet (the first deploy).
 * @returns The D1 bindings, with IDs.
 */
export function writeDeployConfig(create: boolean): D1Binding[] {
  const config = parseJsonc(
    readFileSync(join(webDir, "wrangler.jsonc"), "utf8"),
  );
  const databases = (config.d1_databases ?? []) as D1Binding[];
  for (const db of databases) {
    let id = findDatabaseId(db.database_name);
    if (!id && create) {
      console.log(`Creating D1 database "${db.database_name}"…`);
      wrangler(["d1", "create", db.database_name]);
      id = findDatabaseId(db.database_name);
    }
    if (!id) {
      throw new Error(`Couldn't find D1 database "${db.database_name}"`);
    }
    db.database_id = id;
  }
  writeFileSync(
    join(webDir, deployConfig),
    `${JSON.stringify(config, undefined, 2)}\n`,
  );
  return databases;
}
