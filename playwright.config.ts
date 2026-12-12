import { defineConfig, devices } from "@playwright/test";

const isCI = Boolean(process.env.CI);
const baseURL = process.env.PLAYWRIGHT_BASE_URL ?? "http://localhost:3000";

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
  // `wrangler dev`, against a local D1 with migrations applied.
  webServer: {
    command:
      "pnpm --filter @pma/web migrate:local && pnpm --filter @pma/web preview",
    url: baseURL,
    reuseExistingServer: !isCI,
  },
});
