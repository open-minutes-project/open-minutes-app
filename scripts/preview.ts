/**
 * Deploys or deletes a pull request's Cloudflare Worker Preview of the web
 * app. Runs in CI (`.github/workflows/preview.yml`), or locally with
 * CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID set.
 *
 *   pnpm preview:deploy 123   # after `pnpm build`
 *   pnpm preview:delete 123
 *
 * Each Preview has its own D1 database, so a pull request's migrations and
 * writes never touch production or another pull request. Deploying creates
 * the database if needed, applies migrations, and loads the national directory
 * and the browser tests' sample meetings; every step can be repeated, so a
 * run that was cut short is finished by the next one.
 */
import { randomBytes } from "node:crypto";
import { appendFileSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { loadDirectory } from "./lib/directory.ts";
import { deleteDatabase, writePreviewConfig } from "./lib/preview.ts";
import { deployConfig, wrangler } from "./lib/wrangler.ts";

/** Sample data that is safe to insert again on every deploy. */
const fixtures = ["bodies.sql", "transcript.sql", "reading.sql"];

/**
 * Deploys the Preview and its database.
 * @param name The Preview's name.
 * @param database The Preview's database name.
 */
function deploy(name: string, database: string): void {
  writePreviewConfig(database);
  const remote = ["--remote", "--config", deployConfig];
  wrangler(["d1", "migrations", "apply", "DB", ...remote]);
  loadDirectory(true);
  for (const fixture of fixtures) {
    const file = join(import.meta.dirname, "..", "e2e", "fixtures", fixture);
    wrangler(["d1", "execute", "DB", ...remote, "--yes", "--file", file]);
  }

  const dir = mkdtempSync(join(tmpdir(), "preview-secrets-"));
  try {
    const secrets = join(dir, "secrets.json");
    writeFileSync(
      secrets,
      JSON.stringify({
        BETTER_AUTH_SECRET: randomBytes(32).toString("base64"),
      }),
      { mode: 0o600 },
    );
    const output = wrangler(
      [
        "preview",
        "--config",
        deployConfig,
        "--name",
        name,
        // Settings come from the repo alone, not the dashboard.
        "--ignore-base-config",
        "--secrets-file",
        secrets,
        "--json",
      ],
      { capture: true },
    );
    const { preview } = JSON.parse(output) as { preview: { urls?: string[] } };
    const url = preview.urls?.[0];
    if (!url) throw new Error("The Preview was deployed without a URL");
    console.log(`Preview: ${url}`);
    if (process.env.GITHUB_OUTPUT) {
      appendFileSync(process.env.GITHUB_OUTPUT, `url=${url}\n`);
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/**
 * Deletes the Preview and its database; either may already be gone.
 * @param name The Preview's name.
 * @param database The Preview's database name.
 */
function remove(name: string, database: string): void {
  try {
    wrangler(["preview", "delete", "--name", name, "--skip-confirmation"], {
      capture: true,
    });
    console.log(`Deleted Preview "${name}".`);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    // Cloudflare's code for a Preview that doesn't exist.
    if (!/\b10025\b/u.test(message)) throw error;
    console.log(`No Preview "${name}" to delete.`);
  }
  deleteDatabase(database);
}

const [action, number] = process.argv.slice(2);
if (
  (action !== "deploy" && action !== "delete") ||
  !/^[1-9]\d*$/u.test(number ?? "")
) {
  throw new Error(
    "Usage: node scripts/preview.ts <deploy|delete> <pull request number>",
  );
}
const run = action === "deploy" ? deploy : remove;
run(`pr-${number}`, `public-meetings-pr-${number}`);
