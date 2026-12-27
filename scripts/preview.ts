/**
 * Deploys a Worker Preview of the web app for a pull request (issue #189) and
 * prints its URL. Runs in the `preview` CI job, or locally with
 * CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID set:
 *
 *   pnpm preview --pr 123
 *
 * 1. Looks up or creates the shared preview D1 database and the preview queue
 *    (named in the `previews` block of `apps/web/wrangler.jsonc`), and writes
 *    `wrangler.deploy.json` with the database's ID filled in.
 * 2. Applies all migrations to the preview database, as the production deploy
 *    does.
 * 3. Seeds the preview database from the e2e fixtures and creates the e2e
 *    admin, so a reviewer sees real-looking bodies and meetings and can sign
 *    in to the admin (the credentials are public in `playwright.config.ts`).
 * 4. Runs `wrangler preview --name "pr-<number>"` and prints the preview URL.
 *
 * Expects `pnpm build` to have run first. The ingest Worker is out of scope:
 * its `fetch()` answers 404 and its Cron and Queue triggers can't target a
 * Preview, so its code is unit-tested and a branch that needs to exercise it
 * runs `wrangler dev` locally.
 */
import { parseArgs } from "node:util";

import { adminSql } from "../packages/auth/src/admin-sql.ts";
import { e2eAdmin } from "../playwright.config.ts";
import {
  deployConfig,
  wrangler,
  writePreviewDeployConfig,
  createPreview,
} from "./lib/wrangler.ts";

const { values } = parseArgs({
  options: {
    pr: { type: "string" },
  },
});

const pr = Number(values.pr);
if (!Number.isInteger(pr) || pr <= 0) {
  throw new Error("Usage: pnpm preview --pr <pull-request-number>");
}

// 1. The preview database and queue exist, and the deploy config has the
// database's ID.
const databases = writePreviewDeployConfig();

// 2. Migrations, as the production deploy applies them.
for (const db of databases) {
  wrangler([
    "d1",
    "migrations",
    "apply",
    db.binding,
    "--remote",
    "--force",
    "--config",
    deployConfig,
  ]);
}

// 3. Seed from the e2e fixtures, then the e2e admin, so the preview looks like
// the e2e server and a reviewer can sign in to the admin.
const fixtures = ["bodies.sql", "transcript.sql", "reading.sql", "jobs.sql"];
for (const file of fixtures) {
  wrangler([
    "d1",
    "execute",
    "DB",
    "--remote",
    "--config",
    deployConfig,
    "--file",
    `../../e2e/fixtures/${file}`,
    "--yes",
  ]);
}
const sql = await adminSql({
  email: e2eAdmin.email,
  name: "Preview admin",
  password: e2eAdmin.password,
});
wrangler([
  "d1",
  "execute",
  "DB",
  "--remote",
  "--config",
  deployConfig,
  "--command",
  sql,
  "--yes",
]);

// 4. Deploy the preview and print its URL for the CI job to comment on the PR.
const url = createPreview(pr);
console.log(url);
