/**
 * Runs Wrangler for what `cf` can't do: loading the national directory, which
 * is too big for one query, and giving `nuxt dev` its bindings. Both need a
 * Wrangler config, which is written from the web app's `cloudflare.config.ts`.
 */
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { join } from "node:path";

import { LOCAL_DATABASE_ID } from "../../workers/deploy-settings.ts";
import webConfig from "../../workers/web/cloudflare.config.ts";

export const webDir = join(import.meta.dirname, "..", "..", "apps", "web");

/** The local database and other local data, shared with `cf dev`. */
const localState = join(webDir, "../../workers/web/.cloudflare/state");

/** Config naming the production database, in `apps/web`. Gitignored. */
export const deployConfig = "wrangler.deploy.json";

/** Config naming the local database, in `apps/web`. Gitignored. */
const localConfig = "wrangler.local.json";

type Binding = { type: string } & Record<string, string>;

/** How each kind of binding the web app has reads in a Wrangler config. */
const kinds: Record<string, (binding: string, b: Binding) => object> = {
  // `nuxt dev` serves the files itself.
  assets: () => ({}),
  d1: (binding, b) => ({
    d1_databases: [{ binding, database_name: b.name, database_id: b.id }],
  }),
  queue: (binding, b) => ({
    queues: { producers: [{ binding, queue: b.name }] },
  }),
  "send-email": (name) => ({ send_email: [{ name }] }),
  text: (name, b) => ({ vars: { [name]: b.value } }),
  worker: (binding, b) => ({
    services: [{ binding, service: b.worker, entrypoint: b.exportName }],
  }),
};

/**
 * Merges settings, joining lists.
 * @param into Settings so far.
 * @param from More of them.
 * @returns Both.
 */
function merge(
  into: Record<string, unknown>,
  from: Record<string, unknown>,
): Record<string, unknown> {
  const result = { ...into };
  for (const [key, value] of Object.entries(from)) {
    const before = result[key];
    if (Array.isArray(before)) result[key] = before.concat(value);
    else if (before && typeof before === "object") {
      result[key] = merge(
        before as Record<string, unknown>,
        value as object as Record<string, unknown>,
      );
    } else result[key] = value;
  }
  return result;
}

/**
 * Describes the web app's bindings for Wrangler.
 * @param databaseId The database to use.
 * @returns The config.
 */
export function wranglerConfig(databaseId: string): Record<string, unknown> {
  const { worker } = webConfig as unknown as {
    worker: {
      name: string;
      compatibilityDate: string;
      compatibilityFlags: string[];
      env: Record<string, Binding>;
    };
  };
  let config: Record<string, unknown> = {
    name: worker.name,
    compatibility_date: worker.compatibilityDate,
    compatibility_flags: worker.compatibilityFlags,
  };
  for (const [name, binding] of Object.entries(worker.env)) {
    const convert = kinds[binding.type];
    if (!convert) {
      throw new Error(
        `Say in scripts/lib/wrangler.ts how nuxt dev gets ${name}, a ${binding.type} binding`,
      );
    }
    const own =
      binding.type === "d1" ? { ...binding, id: databaseId } : binding;
    config = merge(
      config,
      convert(name, own as Binding) as Record<string, unknown>,
    );
  }
  return config;
}

/**
 * Writes a config to `apps/web`.
 * @param file Its name.
 * @param databaseId The database to use.
 * @returns The file's path.
 */
function write(file: string, databaseId: string): string {
  const path = join(webDir, file);
  writeFileSync(
    path,
    `${JSON.stringify(wranglerConfig(databaseId), null, 2)}\n`,
  );
  return path;
}

/**
 * Writes `wrangler.deploy.json`, for commands on the production database.
 * @param databaseId The database's ID.
 */
export function writeDeployConfig(databaseId: string): void {
  write(deployConfig, databaseId);
}

/**
 * Writes `wrangler.local.json`, for `nuxt dev` and the local database.
 * @returns Its path.
 */
export function writeLocalConfig(): string {
  return write(localConfig, LOCAL_DATABASE_ID);
}

/**
 * Runs Wrangler in `apps/web`.
 * @param args Arguments for Wrangler. With `--local` it uses the local database.
 * @param options `capture` returns stdout instead of printing it.
 * @returns Captured stdout, or an empty string.
 */
export function wrangler(
  args: string[],
  options: { capture?: boolean } = {},
): string {
  const local = args.includes("--local")
    ? ["--config", writeLocalConfig(), "--persist-to", localState]
    : [];
  const stream = options.capture ? "pipe" : "inherit";
  try {
    const output = execFileSync(
      "pnpm",
      ["exec", "wrangler", ...args, ...local],
      {
        cwd: webDir,
        encoding: "utf8",
        // Keeps Wrangler's banner out of captured `--json` output.
        env: { ...process.env, WRANGLER_HIDE_BANNER: "true" },
        stdio: ["ignore", stream, stream],
      },
    );
    return output ?? "";
  } catch (error) {
    if (options.capture && error instanceof Error && "stderr" in error) {
      const stderr = String(error.stderr).trim();
      if (stderr) throw new Error(stderr, { cause: error });
    }
    throw error;
  }
}
