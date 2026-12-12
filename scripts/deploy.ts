/**
 * Deploys the web app to Cloudflare Workers. Runs in CI on pushes to `main`,
 * or locally with CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID set.
 *
 * 1. Finds the D1 database named in `apps/web/wrangler.jsonc`, creating it on
 *    the first deploy, so its ID never has to be copied into the repo.
 * 2. Writes `wrangler.deploy.json` (gitignored) with that ID filled in.
 * 3. Applies pending migrations to the remote database, then deploys.
 *
 * Expects `pnpm build` to have run first.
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

const webDir = join(import.meta.dirname, "..", "apps", "web");
const deployConfig = "wrangler.deploy.json";

/**
 * Runs wrangler from `apps/web`.
 * @param args Arguments for wrangler.
 * @param capture Return stdout instead of printing it.
 * @returns Captured stdout, or an empty string.
 */
function wrangler(args: string[], capture = false): string {
  const output = execFileSync("pnpm", ["exec", "wrangler", ...args], {
    cwd: webDir,
    encoding: "utf8",
    // Keeps wrangler's banner out of captured `--json` output.
    env: { ...process.env, WRANGLER_HIDE_BANNER: "true" },
    stdio: capture ? ["ignore", "pipe", "inherit"] : "inherit",
  });
  return output ?? "";
}

/**
 * Looks up a D1 database in the account by name.
 * @param name The database name.
 * @returns Its ID, or `undefined` if there is none.
 */
function findDatabaseId(name: string): string | undefined {
  const list = JSON.parse(wrangler(["d1", "list", "--json"], true)) as
    | D1ListEntry[]
    | undefined;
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

const config = parseJsonc(readFileSync(join(webDir, "wrangler.jsonc"), "utf8"));
const databases = (config.d1_databases ?? []) as D1Binding[];

for (const db of databases) {
  let id = findDatabaseId(db.database_name);
  if (!id) {
    console.log(`Creating D1 database "${db.database_name}"…`);
    wrangler(["d1", "create", db.database_name]);
    id = findDatabaseId(db.database_name);
  }
  if (!id) {
    throw new Error(`Couldn't find or create D1 "${db.database_name}"`);
  }
  db.database_id = id;
}

writeFileSync(
  join(webDir, deployConfig),
  `${JSON.stringify(config, undefined, 2)}\n`,
);

for (const db of databases) {
  wrangler([
    "d1",
    "migrations",
    "apply",
    db.binding,
    "--remote",
    "--config",
    deployConfig,
  ]);
}
wrangler(["deploy", "--config", deployConfig]);
