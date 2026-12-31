/**
 * Deploys the app's two Workers to Cloudflare: the ingest Worker
 * (`workers/ingest`) and the web app. Runs in CI on pushes to `main`, or
 * locally with CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID set.
 *
 * 1. Finds the D1 database named in `apps/web/wrangler.jsonc`, creating it on
 *    the first deploy, so its ID never has to be copied into the repo.
 * 2. Writes `wrangler.deploy.json` (gitignored) for each Worker with that ID
 *    filled in, plus the vendor tunnel (ADR 0023) if VENDOR_TUNNEL_ID is set.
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
 *    as `TURNSTILE_SITE_KEY` and `TURNSTILE_SECRET_KEY`. The ingest Worker
 *    likewise gets a key for signing notifications, `PUSH_SIGNING_KEY`
 *    (`lib/push-key.ts`), once: replacing it turns everyone's off.
 *
 * First it checks that this is exactly the release that was built and tested
 * (`lib/release.ts`), so run `pnpm build && pnpm release:manifest` before it.
 * Last it writes `release/record.json`: the commits, digests, migrations,
 * plugin versions and Worker versions that went live.
 *
 * With `--rehearse` it checks and bundles the same files but deploys nothing
 * and needs no Cloudflare access; CI does this on every pull request.
 */
import { randomBytes } from "node:crypto";
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { loadDirectory } from "./lib/directory.ts";
import { needsPushKey, newPushKey, PUSH_SECRET } from "./lib/push-key.ts";
import {
  deployedVersions,
  effectivePlugins,
  lastMigration,
  RECORD_FILE,
  uploadedPlugins,
  type ReleaseRecord,
} from "./lib/release-record.ts";
import { verifyRelease, writeJson } from "./lib/release.ts";
import { ensureTurnstile } from "./lib/turnstile.ts";
import {
  deploymentOrder,
  deployConfig,
  ensureResources,
  ingestDir,
  webDir,
  webHostnames,
  wrangler,
  workerExists,
  writeDeployConfig,
  writeRehearsalConfig,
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

const root = join(import.meta.dirname, "..");
const manifest = verifyRelease(root);
// Names the commits on each Worker version, so they can be traced from
// Cloudflare too.
const deployCommand = [
  "deploy",
  "--config",
  deployConfig,
  "--tag",
  manifest.app.slice(0, 12),
  "--message",
  `app ${manifest.app.slice(0, 12)}, plugins ${manifest.plugins.slice(0, 12)}, build ${manifest.build.slice(0, 12)}`,
];

/**
 * Deploys the web app with its required secrets.
 * @returns Nothing.
 */
async function deployWeb(): Promise<void> {
  const deployArgs = [...deployCommand];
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

/**
 * Deploys the ingest Worker, with a new key for signing notifications if it
 * has none.
 * @returns Nothing.
 */
async function deployIngest(): Promise<void> {
  if (!needsPushKey()) {
    wrangler(deployCommand, { cwd: ingestDir });
    return;
  }
  console.log(`Generating ${PUSH_SECRET}…`);
  const secretsDir = mkdtempSync(join(tmpdir(), "deploy-secrets-"));
  try {
    const file = join(secretsDir, "secrets.json");
    const secrets = { [PUSH_SECRET]: await newPushKey() };
    writeFileSync(file, JSON.stringify(secrets), { mode: 0o600 });
    // Additive: secrets already on the Worker are kept.
    wrangler([...deployCommand, "--secrets-file", file], { cwd: ingestDir });
  } finally {
    rmSync(secretsDir, { recursive: true, force: true });
  }
}

/**
 * Brings the database up to date.
 * @returns The last migration before and after.
 */
function migrate(): ReleaseRecord["migrations"] {
  const databases = writeDeployConfig(true);
  const from = lastMigration(deployConfig);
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
  return { from, to: lastMigration(deployConfig) };
}

/**
 * Deploys both Workers, in the order that's safe.
 * @returns Nothing.
 */
async function deployWorkers(): Promise<void> {
  if (deploymentOrder(workerExists(ingestDir))[0] === "web") {
    await deployWeb();
    await deployIngest();
  } else {
    await deployIngest();
    await deployWeb();
  }
}

/**
 * Bundles both Workers as a deploy would, and stops there.
 * @returns Nothing.
 */
function rehearse(): void {
  for (const dir of [webDir, ingestDir]) {
    writeRehearsalConfig(dir);
    wrangler([...deployCommand, "--dry-run"], { cwd: dir });
  }
}

const { files: _files, ...release } = manifest;
const record: ReleaseRecord = {
  ...release,
  at: new Date().toISOString(),
  rehearsal: process.argv.includes("--rehearse"),
  migrations: { from: null, to: null },
  effectivePlugins: effectivePlugins(manifest.pluginVersions, []),
  workers: {},
};

if (record.rehearsal) {
  rehearse();
  writeJson(join(root, RECORD_FILE), record);
} else {
  const report = join(mkdtempSync(join(tmpdir(), "deploy-")), "report.ndjson");
  process.env.WRANGLER_OUTPUT_FILE_PATH = report;
  try {
    record.migrations = migrate();
    loadDirectory(true);
    ensureResources(ingestDir);
    writeDeployConfig(false, ingestDir);
    await deployWorkers();
    record.effectivePlugins = effectivePlugins(
      manifest.pluginVersions,
      uploadedPlugins(deployConfig),
    );
  } finally {
    // Written even when a step fails, to show how far it got.
    if (existsSync(report)) {
      record.workers = deployedVersions(readFileSync(report, "utf8"));
    }
    writeJson(join(root, RECORD_FILE), record);
  }
}
