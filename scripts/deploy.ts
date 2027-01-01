/**
 * Deploys the app's two Workers to Cloudflare: the ingest Worker
 * (`workers/ingest`) and the web app. Runs in CI on pushes to `main`, or
 * locally with CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID set.
 *
 * 1. Finds the D1 database the Workers name, creating it on the first deploy,
 *    so its ID never has to be copied into the repo.
 * 2. Passes its ID to both `cloudflare.config.ts` files, and the vendor tunnel
 *    (ADR 0023) to the ingest Worker's if VENDOR_TUNNEL_ID is set.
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
import { existsSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import {
  deploymentOrder,
  ensureResources,
  findDatabase,
  workerExists,
  workerNames,
} from "./lib/account.ts";
import { cf, cfIngestDir, cfWebDir, migrationsDir } from "./lib/cf.ts";
import { loadDirectory } from "./lib/directory.ts";
import {
  deployedVersions,
  effectivePlugins,
  lastMigration,
  RECORD_FILE,
  uploadedPlugins,
  type ReleaseRecord,
} from "./lib/release-record.ts";
import { verifyRelease, writeJson } from "./lib/release.ts";
import {
  missingIngestSecrets,
  missingWebSecrets,
  withSecrets,
} from "./lib/worker-secrets.ts";
import { writeDeployConfig } from "./lib/wrangler.ts";

const root = join(import.meta.dirname, "..");
const manifest = verifyRelease(root);
// Names the commits on each Worker version, so they can be traced from
// Cloudflare too.
const deployCommand = [
  "deploy",
  // Everything a Worker binds exists by now. A missing one is an error, not
  // something to create.
  "--no-provision",
  "--tag",
  manifest.app.slice(0, 12),
  "--message",
  `app ${manifest.app.slice(0, 12)}, plugins ${manifest.plugins.slice(0, 12)}, build ${manifest.build.slice(0, 12)}`,
];

/**
 * Deploys the web app with its required secrets.
 * @param databaseId The database's ID.
 * @returns Nothing.
 */
async function deployWeb(databaseId: string): Promise<void> {
  withSecrets(await missingWebSecrets(), (extra, env) => {
    cf([...deployCommand, ...extra], {
      env: { ...env, DEPLOY_DATABASE_ID: databaseId },
    });
  });
}

/**
 * Deploys the ingest Worker, with a new key for signing notifications if it
 * has none.
 * @param databaseId The database's ID.
 * @returns Nothing.
 */
async function deployIngest(databaseId: string): Promise<void> {
  withSecrets(await missingIngestSecrets(), (extra, env) => {
    cf([...deployCommand, ...extra], {
      cwd: cfIngestDir,
      env: { ...env, DEPLOY_DATABASE_ID: databaseId },
    });
  });
}

/**
 * Brings the database up to date.
 * @param databaseId The database's ID.
 * @returns The last migration before and after.
 */
function migrate(databaseId: string): ReleaseRecord["migrations"] {
  const from = lastMigration(databaseId);
  cf(["d1", "migrations", "apply", databaseId, "--dir", migrationsDir]);
  return { from, to: lastMigration(databaseId) };
}

/**
 * Deploys both Workers, in the order that's safe.
 * @param databaseId The database's ID.
 * @returns Nothing.
 */
async function deployWorkers(databaseId: string): Promise<void> {
  if (deploymentOrder(workerExists(workerNames.ingest))[0] === "web") {
    await deployWeb(databaseId);
    await deployIngest(databaseId);
  } else {
    await deployIngest(databaseId);
    await deployWeb(databaseId);
  }
}

/** Bundles both Workers as a deploy would, and stops there. */
function rehearse(): void {
  for (const cwd of [cfWebDir, cfIngestDir]) {
    cf([...deployCommand, "--dry-run"], { cwd });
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
    const databaseId = findDatabase(true);
    record.migrations = migrate(databaseId);
    writeDeployConfig(databaseId);
    loadDirectory(true);
    ensureResources();
    await deployWorkers(databaseId);
    record.effectivePlugins = effectivePlugins(
      manifest.pluginVersions,
      uploadedPlugins(databaseId),
    );
  } finally {
    // Written even when a step fails, to show how far it got.
    if (existsSync(report)) {
      record.workers = deployedVersions(readFileSync(report, "utf8"));
    }
    writeJson(join(root, RECORD_FILE), record);
  }
}
