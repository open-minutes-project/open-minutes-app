import { defineConfig, devices } from "@playwright/test";

const isCI = Boolean(process.env.CI);
const baseURL = process.env.PLAYWRIGHT_BASE_URL ?? "http://localhost:3000";

/** The admin that `e2e/admin.spec.ts` signs in as, created before the server starts. */
export const e2eAdmin = {
  email: "e2e-admin@example.org",
  password: "e2e admin password",
};
// Only signs cookies for the local test server.
const e2eSecret = "e2e-only-secret-not-used-anywhere-else";

export default defineConfig({
  testDir: "./e2e",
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
  webServer: {
    timeout: 120_000,
    command: [
      "pnpm --filter @pma/web migrate:local",
      "pnpm directory:load",
      "pnpm --filter @pma/web exec wrangler d1 execute DB --local --file ../../e2e/fixtures/bodies.sql",
      "pnpm --filter @pma/web exec wrangler d1 execute DB --local --file ../../e2e/fixtures/transcript.sql",
      "pnpm --filter @pma/web exec wrangler d1 execute DB --local --file ../../e2e/fixtures/reading.sql",
      `ADMIN_PASSWORD='${e2eAdmin.password}' pnpm admin:create --email ${e2eAdmin.email}`,
      "pnpm --filter @pma/web exec wrangler d1 execute DB --local --file ../../e2e/fixtures/jobs.sql",
      "pnpm --filter @pma/web exec wrangler d1 execute DB --local --file ../../e2e/fixtures/mcp.sql",
      `pnpm --filter @pma/web preview --var BETTER_AUTH_SECRET:${e2eSecret} --var E2E_OUTBOX:1`,
    ].join(" && "),
    url: baseURL,
    reuseExistingServer: !isCI,
  },
});
