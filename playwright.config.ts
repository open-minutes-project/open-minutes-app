import { defineConfig, devices } from "@playwright/test";

const isCI = Boolean(process.env.CI);
const baseURL = process.env.PLAYWRIGHT_BASE_URL ?? "http://localhost:3000";

/** The admin that `e2e/admin.spec.ts` signs in as, created before the server starts. */
export const e2eAdmin = {
  email: "e2e-admin@example.org",
  password: "e2e admin password",
};
/** A second admin, whose access `e2e/admin-security.spec.ts` sets up and resets. */
export const e2eDisposableAdmin = {
  email: "e2e-disposable@example.org",
  password: "e2e disposable password",
};
// Only signs cookies for the local test server.
const e2eSecret = "e2e-only-secret-not-used-anywhere-else";

/**
 * CI splits the spec files over three runners, set by `E2E_SHARD` (1 to 3).
 * Playwright's own `--shard` splits by number of tests, which gives one shard
 * half the work, so the slowest files are placed by hand to even out the time.
 * The last shard runs every file not listed, so a new spec always runs.
 */
const placedSpecs = [
  ["accessibility", "admin-plugins", "admin"],
  [
    "contributions",
    "admin-sources",
    "admin-background-work",
    "meeting-transcription",
  ],
].map((names) => names.map((name) => `**/e2e/${name}.spec.ts`));

/**
 * Picks the spec files for one shard.
 * @param shard The shard's number, from 1; every file runs when it's unset.
 * @returns Playwright's file filters.
 */
function shardFiles(shard: string | undefined): {
  testMatch?: string[];
  testIgnore?: string[];
} {
  if (!shard) return {};
  const index = Number(shard) - 1;
  if (index === placedSpecs.length) return { testIgnore: placedSpecs.flat() };
  const testMatch = placedSpecs[index];
  if (!testMatch) throw new Error(`E2E_SHARD=${shard} is not a shard`);
  return { testMatch };
}

export default defineConfig({
  testDir: "./e2e",
  ...shardFiles(process.env.E2E_SHARD),
  fullyParallel: true,
  forbidOnly: isCI,
  retries: isCI ? 2 : 0,
  ...(isCI ? { workers: 1 } : {}),
  reporter: isCI ? [["github"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL,
    trace: "on-first-retry",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  // Serves the production build (`pnpm build` first) in workerd via
  // `wrangler dev`, against a local D1 with migrations applied and an admin.
  // `ADMIN_MFA:enroll` lets that admin in without a second factor, which
  // production requires.
  webServer: {
    timeout: 120_000,
    command: [
      "pnpm --filter @pma/web migrate:local",
      "pnpm directory:load",
      "pnpm --filter @pma/web exec wrangler d1 execute DB --local --file ../../e2e/fixtures/bodies.sql",
      "pnpm --filter @pma/web exec wrangler d1 execute DB --local --file ../../e2e/fixtures/transcript.sql",
      "pnpm --filter @pma/web exec wrangler d1 execute DB --local --file ../../e2e/fixtures/reading.sql",
      "pnpm --filter @pma/web exec wrangler d1 execute DB --local --file ../../e2e/fixtures/titles.sql",
      "pnpm --filter @pma/web exec wrangler d1 execute DB --local --file ../../e2e/fixtures/statuses.sql",
      "pnpm --filter @pma/web exec wrangler d1 execute DB --local --file ../../e2e/fixtures/speakers.sql",
      "pnpm --filter @pma/web exec wrangler d1 execute DB --local --file ../../e2e/fixtures/reader-suggestions.sql",
      "pnpm --filter @pma/web exec wrangler d1 execute DB --local --file ../../e2e/fixtures/mobile.sql",
      "pnpm --filter @pma/web exec wrangler d1 execute DB --local --file ../../e2e/fixtures/notifications.sql",
      "pnpm --filter @pma/web exec wrangler d1 execute DB --local --file ../../e2e/fixtures/news.sql",
      `ADMIN_PASSWORD='${e2eAdmin.password}' pnpm admin:create --email ${e2eAdmin.email}`,
      `ADMIN_PASSWORD='${e2eDisposableAdmin.password}' pnpm admin:create --reset-second-factor --email ${e2eDisposableAdmin.email}`,
      "pnpm --filter @pma/web exec wrangler d1 execute DB --local --file ../../e2e/fixtures/jobs.sql",
      "pnpm --filter @pma/web exec wrangler d1 execute DB --local --file ../../e2e/fixtures/mcp.sql",
      `pnpm --filter @pma/web preview --var BETTER_AUTH_SECRET:${e2eSecret} --var E2E_OUTBOX:1 --var ADMIN_MFA:enroll --var ACCOUNT_SIGN_UPS:open`,
    ].join(" && "),
    url: baseURL,
    reuseExistingServer: !isCI,
  },
});
