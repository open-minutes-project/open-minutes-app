/**
 * Deploys the web app to Cloudflare Workers. Runs in CI on pushes to `main`,
 * or locally with CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID set.
 *
 * 1. Finds the D1 database named in `apps/web/wrangler.jsonc`, creating it on
 *    the first deploy, so its ID never has to be copied into the repo.
 * 2. Writes `wrangler.deploy.json` (gitignored) with that ID filled in.
 * 3. Applies pending migrations to the remote database.
 * 4. Deploys. If the Worker has no `BETTER_AUTH_SECRET` yet (the first
 *    deploy), generates one and uploads it with the deploy. It is never
 *    printed or stored anywhere else; replacing it signs everyone out.
 *
 * Expects `pnpm build` to have run first.
 */
import { randomBytes } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { deployConfig, wrangler, writeDeployConfig } from "./lib/wrangler.ts";

const AUTH_SECRET = "BETTER_AUTH_SECRET";

/**
 * Lists the names of the deployed Worker's secrets.
 * @returns Secret names; empty before the first deploy.
 */
function secretNames(): string[] {
  try {
    const list = JSON.parse(
      wrangler(["secret", "list", "--config", deployConfig], {
        capture: true,
      }),
    ) as { name: string }[];
    return list.map((secret) => secret.name);
  } catch {
    // The Worker doesn't exist yet.
    return [];
  }
}

const databases = writeDeployConfig(true);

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

const deployArgs = ["deploy", "--config", deployConfig];
const secretsDir = mkdtempSync(join(tmpdir(), "deploy-secrets-"));
try {
  if (!secretNames().includes(AUTH_SECRET)) {
    console.log(`Generating ${AUTH_SECRET} for the first deploy…`);
    const file = join(secretsDir, "secrets.json");
    writeFileSync(
      file,
      JSON.stringify({ [AUTH_SECRET]: randomBytes(32).toString("base64") }),
      { mode: 0o600 },
    );
    // Additive: secrets already on the Worker are kept.
    deployArgs.push("--secrets-file", file);
  }
  wrangler(deployArgs);
} finally {
  rmSync(secretsDir, { recursive: true, force: true });
}
