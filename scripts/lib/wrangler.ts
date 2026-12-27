// eslint-disable max-lines
/**
 * Helpers for scripts that run wrangler against the app's Workers (the web
 * app and the ingest Worker) and their D1 database, R2 bucket and queue,
 * locally or in the Cloudflare account.
 */
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

interface D1Binding {
  binding: string;
  database_name: string;
  database_id?: string;
}

interface QueueProducer {
  binding: string;
  queue: string;
}

interface D1ListEntry {
  name: string;
  uuid: string;
}

const webDir = join(import.meta.dirname, "..", "..", "apps", "web");
export const ingestDir = join(
  import.meta.dirname,
  "..",
  "..",
  "workers",
  "ingest",
);

/**
 * Config written by `writeDeployConfig`, relative to the Worker's directory.
 * Gitignored.
 */
export const deployConfig = "wrangler.deploy.json";

/** The two Workers deployed together. */
export type DeploymentTarget = "ingest" | "web";

/**
 * Orders deployments so an old API never sees jobs it cannot understand.
 * @param ingestExists Whether the ingest Worker is already deployed.
 * @returns The Worker directories in deployment order.
 */
export function deploymentOrder(ingestExists: boolean): DeploymentTarget[] {
  return ingestExists ? ["web", "ingest"] : ["ingest", "web"];
}

/**
 * Runs wrangler, from `apps/web` unless `cwd` says otherwise.
 * @param args Arguments for wrangler.
 * @param options `capture` returns stdout instead of printing it; `input`
 *   is written to stdin; `cwd` is the Worker's directory.
 * @returns Captured stdout, or an empty string.
 */
export function wrangler(
  args: string[],
  options: { capture?: boolean; input?: string; cwd?: string } = {},
): string {
  try {
    const output = execFileSync("pnpm", ["exec", "wrangler", ...args], {
      cwd: options.cwd ?? webDir,
      encoding: "utf8",
      // Keeps wrangler's banner out of captured `--json` output.
      env: { ...process.env, WRANGLER_HIDE_BANNER: "true" },
      ...(options.input === undefined ? {} : { input: options.input }),
      stdio: [
        options.input === undefined ? "ignore" : "pipe",
        options.capture ? "pipe" : "inherit",
        options.capture ? "pipe" : "inherit",
      ],
    });
    return output ?? "";
  } catch (error) {
    if (
      options.capture &&
      error &&
      typeof error === "object" &&
      "stderr" in error
    ) {
      const stderr = String(error.stderr).trim();
      if (stderr) throw new Error(stderr, { cause: error });
    }
    throw error;
  }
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
 * Reads a Worker's `wrangler.jsonc`.
 * @param dir The Worker's directory.
 * @returns The parsed config.
 */
function readConfig(dir: string): Record<string, unknown> {
  return parseJsonc(readFileSync(join(dir, "wrangler.jsonc"), "utf8"));
}

/**
 * The web app's custom domains, from its routes.
 * @returns Hostnames, such as `openminutesproject.org`.
 */
export function webHostnames(): string[] {
  const routes = (readConfig(webDir).routes ?? []) as { pattern: string }[];
  return routes.map((route) => route.pattern);
}

/**
 * Checks whether a wrangler lookup succeeds, without printing its output.
 * @param args Arguments for wrangler, such as `["queues", "info", name]`.
 * @returns Whether wrangler exited cleanly.
 */
function exists(args: string[]): boolean {
  try {
    wrangler(args, { capture: true });
    return true;
  } catch {
    return false;
  }
}

/**
 * Checks whether a Worker described by a local config already exists.
 * @param dir The Worker's directory.
 * @returns Whether the account has that Worker.
 */
export function workerExists(dir: string): boolean {
  const name = readConfig(dir).name;
  if (typeof name !== "string") {
    throw new TypeError(`No Worker name in ${join(dir, "wrangler.jsonc")}`);
  }
  try {
    wrangler(["deployments", "list", "--name", name], { capture: true });
    return true;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (/\b10007\b|script.*not found|does not exist/iu.test(message)) {
      return false;
    }
    throw error;
  }
}

/**
 * Creates the R2 buckets and queues a Worker's config names, if missing.
 * @param dir The Worker's directory.
 */
export function ensureResources(dir: string): void {
  const config = readConfig(dir);
  const buckets = (config.r2_buckets ?? []) as { bucket_name: string }[];
  const queueConfig = (config.queues ?? {}) as {
    producers?: { queue: string }[];
    consumers?: { queue: string }[];
  };
  const queues = new Set(
    [...(queueConfig.producers ?? []), ...(queueConfig.consumers ?? [])].map(
      (q) => q.queue,
    ),
  );
  for (const { bucket_name: name } of buckets) {
    if (!exists(["r2", "bucket", "info", name])) {
      console.log(`Creating R2 bucket "${name}"…`);
      wrangler(["r2", "bucket", "create", name]);
    }
  }
  for (const name of queues) {
    if (!exists(["queues", "info", name])) {
      console.log(`Creating queue "${name}"…`);
      wrangler(["queues", "create", name]);
    }
  }
}

/**
 * Explains a missing database. The usual cause is wrangler pointing at a
 * different account from the one CI deploys to, so name the account searched.
 * @param name The database name.
 * @returns A message that says how to point wrangler at the right account.
 */
function missingDatabaseMessage(name: string): string {
  const account = process.env.CLOUDFLARE_ACCOUNT_ID;
  return [
    `No D1 database named "${name}" in ${account ? `account ${account}` : "the account wrangler chose"}.`,
    "It's created by the first deploy, in the account set by the repo's CLOUDFLARE_ACCOUNT_ID variable.",
    "Point wrangler at that account and try again:",
    "  export CLOUDFLARE_ACCOUNT_ID=<the repo variable's value>",
    "and either run `pnpm --filter @pma/web exec wrangler login` with a user who can reach it,",
    "or export CLOUDFLARE_API_TOKEN=<a token for that account with D1 Edit>.",
    "`pnpm --filter @pma/web exec wrangler whoami` shows which accounts wrangler can see.",
  ].join("\n");
}

/**
 * Writes `wrangler.deploy.json` next to a Worker's `wrangler.jsonc`, with
 * each D1 database's ID filled in, looked up by name, so IDs never have to be
 * copied into the repo.
 * @param create Create a database that doesn't exist yet (the first deploy).
 * @param dir The Worker's directory; the web app by default.
 * @returns The D1 bindings, with IDs.
 */
export function writeDeployConfig(
  create: boolean,
  dir: string = webDir,
): D1Binding[] {
  const config = readConfig(dir);
  const databases = (config.d1_databases ?? []) as D1Binding[];
  for (const db of databases) {
    let id = findDatabaseId(db.database_name);
    if (!id && create) {
      console.log(`Creating D1 database "${db.database_name}"…`);
      wrangler(["d1", "create", db.database_name]);
      id = findDatabaseId(db.database_name);
    }
    if (!id) {
      throw new Error(missingDatabaseMessage(db.database_name));
    }
    db.database_id = id;
  }
  writeFileSync(
    join(dir, deployConfig),
    `${JSON.stringify(config, undefined, 2)}\n`,
  );
  return databases;
}

/**
 * The Worker Preview name for a pull request: one preview per PR number,
 * stable across pushes and one-to-one with the PR for cleanup (issue #189).
 * @param number The pull request number.
 * @returns The preview name, such as `pr-123`.
 */
export function previewName(number: number): string {
  return `pr-${number}`;
}

/**
 * The web app's Worker Preview settings, from the `previews` block in
 * `apps/web/wrangler.jsonc` (issue #189).
 * @returns The D1 bindings and queue producers the preview uses.
 */
function previewBindings(): {
  databases: D1Binding[];
  queues: QueueProducer[];
} {
  const previews = readConfig(webDir).previews as
    | {
        d1_databases?: D1Binding[];
        queues?: { producers?: QueueProducer[] };
      }
    | undefined;
  return {
    databases: previews?.d1_databases ?? [],
    queues: previews?.queues?.producers ?? [],
  };
}

/**
 * Looks up or creates the Worker Preview resources the `previews` block names:
 * the shared preview D1 database and the preview queue. Mirrors
 * `ensureResources` for the preview bindings, so the preview's database and
 * queue exist before `wrangler preview` resolves them by name.
 * @returns The D1 bindings, with IDs.
 */
export function ensurePreviewResources(): D1Binding[] {
  const { databases, queues } = previewBindings();
  for (const db of databases) {
    let id = findDatabaseId(db.database_name);
    if (!id) {
      console.log(`Creating D1 database "${db.database_name}"…`);
      wrangler(["d1", "create", db.database_name]);
      id = findDatabaseId(db.database_name);
    }
    if (!id) {
      throw new Error(missingDatabaseMessage(db.database_name));
    }
    db.database_id = id;
  }
  for (const { queue: name } of queues) {
    if (!exists(["queues", "info", name])) {
      console.log(`Creating queue "${name}"…`);
      wrangler(["queues", "create", name]);
    }
  }
  return databases;
}

/**
 * Writes `wrangler.deploy.json` for a Worker Preview, with the preview D1
 * database's ID filled in (the queue is resolved by name at deploy time).
 * @returns The D1 bindings, with IDs.
 */
export function writePreviewDeployConfig(): D1Binding[] {
  const databases = ensurePreviewResources();
  const config = readConfig(webDir);
  writeFileSync(
    join(webDir, deployConfig),
    `${JSON.stringify(config, undefined, 2)}\n`,
  );
  return databases;
}

/**
 * Deploys the web app's Worker Preview named `pr-<number>` (issue #189) and
 * returns its URL. Expects `pnpm build` to have run first.
 * @param number The pull request number.
 * @returns The preview URL.
 */
export function createPreview(number: number): string {
  const name = previewName(number);
  writePreviewDeployConfig();
  const output = wrangler(["preview", "--name", name, "--json"], {
    capture: true,
  });
  // Parse from the first `{`, so any banner or log line before the JSON is
  // ignored.
  const { preview_urls: urls } = JSON.parse(
    output.slice(output.indexOf("{")),
  ) as {
    preview_urls?: string[];
  };
  const url = urls?.[0];
  if (!url) {
    throw new Error(`wrangler preview for "${name}" returned no URL`);
  }
  return url;
}

/**
 * Deletes the web app's Worker Preview named `pr-<number>` (issue #189).
 * @param number The pull request number.
 */
export function deletePreview(number: number): void {
  const name = previewName(number);
  wrangler(["preview", "delete", "--name", name, "--skip-confirmation"]);
}
