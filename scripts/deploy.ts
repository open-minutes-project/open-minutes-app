/**
 * Deploys the app's two Workers to Cloudflare: the ingest Worker
 * (`workers/ingest`) and the web app. Runs in CI on pushes to `main`, or
 * locally with CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID set.
 *
 * 1. Finds the D1 database named in `apps/web/wrangler.jsonc`, creating it on
 *    the first deploy, so its ID never has to be copied into the repo.
 * 2. Writes `wrangler.deploy.json` (gitignored) for each Worker with that ID
 *    filled in, plus the vendor tunnel (ADR 0021) if VENDOR_TUNNEL_ID is set.
 * 3. Applies pending migrations and refreshes changed directory data.
 * 4. Creates the R2 buckets and queue the ingest Worker uses, if missing. This
 *    needs the token's "Workers R2 Storage: Edit" and "Queues: Edit"; if it
 *    fails, nothing new is deployed.
 * 5. Deploys the Workers in an order safe for a live upgrade: on an existing
 *    deployment the new web API goes first, so the previous API never sees a
 *    new audio-source job; on the first deploy ingest goes first because the
 *    web app binds its service. If the web Worker has no
 *    `BETTER_AUTH_SECRET` yet (the first deploy), generates one and uploads
 *    it with the deploy. It is never printed or stored anywhere else;
 *    replacing it signs everyone out. If it has no Turnstile keys yet, finds
 *    or creates the sign-in widget (`lib/turnstile.ts`) and uploads its keys
 *    as `TURNSTILE_SITE_KEY` and `TURNSTILE_SECRET_KEY`.
 *
 * Expects `pnpm build` to have run first.
 */
import { randomBytes } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { loadDirectory } from "./lib/directory.ts";
import { ensureTurnstile } from "./lib/turnstile.ts";
import {
  deploymentOrder,
  deployConfig,
  ensureResources,
  ingestDir,
  webHostnames,
  wrangler,
  workerExists,
  writeDeployConfig,
} from "./lib/wrangler.ts";

const AUTH_SECRET = "BETTER_AUTH_SECRET";
const TURNSTILE_SECRET = "TURNSTILE_SECRET_KEY";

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

loadDirectory(true);
ensureResources(ingestDir);
writeDeployConfig(false, ingestDir);

/**
 * Deploys the web app with its required secrets.
 * @returns Nothing.
 */
async function deployWeb(): Promise<void> {
  const deployArgs = ["deploy", "--config", deployConfig];
  const secretsDir = mkdtempSync(join(tmpdir(), "deploy-secrets-"));
  try {
    const existing = secretNames();
    const secrets: Record<string, string> = {};
    if (!existing.includes(AUTH_SECRET)) {
      console.log(`Generating ${AUTH_SECRET} for the first deploy…`);
      secrets[AUTH_SECRET] = randomBytes(32).toString("base64");
    }
    if (!existing.includes(TURNSTILE_SECRET)) {
      const keys = await ensureTurnstile(webHostnames());
      if (keys) {
        secrets.TURNSTILE_SITE_KEY = keys.siteKey;
        secrets[TURNSTILE_SECRET] = keys.secretKey;
      }
    }
    if (Object.keys(secrets).length > 0) {
      const file = join(secretsDir, "secrets.json");
      writeFileSync(file, JSON.stringify(secrets), { mode: 0o600 });
      // Additive: secrets already on the Worker are kept.
      deployArgs.push("--secrets-file", file);
    }
    wrangler(deployArgs);
  } finally {
    rmSync(secretsDir, { recursive: true, force: true });
  }
}

if (deploymentOrder(workerExists(ingestDir))[0] === "web") {
  await deployWeb();
  wrangler(["deploy", "--config", deployConfig], { cwd: ingestDir });
} else {
  wrangler(["deploy", "--config", deployConfig], { cwd: ingestDir });
  await deployWeb();
}
