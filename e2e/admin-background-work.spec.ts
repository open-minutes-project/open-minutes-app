import {
  expect,
  test,
  type Browser,
  type BrowserContext,
  type Page,
} from "@playwright/test";

import { e2eAdmin } from "../playwright.config.ts";
import { openAdminPage } from "./admin-edits-helpers.ts";
import { expectAccessible, signInAsAdmin } from "./admin-helpers.ts";

// Seeded in e2e/fixtures/jobs.sql for these specs alone.
const retryRunId = "job_run_01m9v65n86fa2t9xq3c7k4r8w0";
const cancelRunId = "job_run_01m9v65n86gc5d2yb7e9m3s1h4";
const stuckRunId = "job_run_01m9v65n88hd6e3zc8f0n4t2j5";

// Signed in once and shared, so these specs don't use up the sign-in rate
// limit that other admin specs share.
let adminState: Awaited<ReturnType<BrowserContext["storageState"]>>;

/**
 * Opens an admin page with the shared session once Nuxt has hydrated its
 * buttons, so a click isn't lost on the server-rendered markup.
 * @param browser The test browser.
 * @param path The admin path to open.
 * @returns The loaded page.
 */
async function openAdmin(browser: Browser, path: string): Promise<Page> {
  const page = await openAdminPage(browser, adminState);
  await page.goto(path, { waitUntil: "networkidle" });
  return page;
}

/**
 * Checks the admin Overview, Activity, a run's page and the Schedule for
 * accessibility in one color scheme.
 * @param page The signed-in page.
 * @param colorScheme The emulated device scheme.
 * @returns Nothing.
 */
async function expectAdminAccessible(
  page: Page,
  colorScheme: "light" | "dark",
): Promise<void> {
  await page.emulateMedia({ colorScheme });
  await page.goto("/admin");
  await expect(page.getByTestId("overview-health")).toBeVisible();
  await expectAccessible(page);
  await page.goto("/admin/activity");
  await expect(page.getByTestId("activity-runs")).toBeVisible();
  await expectAccessible(page);
  await page.goto(`/admin/activity/${retryRunId}`);
  await expect(page.getByTestId("run-history")).toBeVisible();
  await expectAccessible(page);
  await page.goto("/admin/schedule");
  await expect(page.getByTestId("schedule-imports")).toBeVisible();
  await expectAccessible(page);
}

test.describe.configure({ mode: "serial" });

test("the Overview shows background work and what needs attention", async ({
  page,
}) => {
  test.setTimeout(90_000);
  await signInAsAdmin(page, "/admin");
  adminState = await page.context().storageState();

  await expect(
    page.getByRole("heading", { level: 1, name: "Overview" }),
  ).toBeVisible();
  await expect(page.getByTestId("stat-failed")).toBeVisible();
  // The seeded failures are older than a day, so only live trouble shows.
  await expect(page.getByTestId("needs-attention")).toBeVisible();
  await expect(page.getByTestId("stat-stuck")).toBeVisible();
  await expect(page.getByTestId("needs-attention")).toContainText(
    "Subscriber notices",
  );
  await page.getByTestId("stat-queued").click();
  await expect(page).toHaveURL(/\/admin\/activity\?status=queued/u);
  await expect(page.getByTestId("activity-runs")).toContainText(
    "E2E Transcription Active",
  );
});

// Retry and Cancel run before "Run now" queues every enabled source's
// import, which would make the seeded failed import's retry a duplicate.
test("a run's page shows its error and who asked, and the admin can retry it", async ({
  browser,
}) => {
  const page = await openAdmin(browser, `/admin/activity/${retryRunId}`);
  await expect(page.getByTestId("run-error-detail")).toContainText(
    "Seeded retry failure: the listing page was missing",
  );
  await expect(page.getByTestId("run-facts")).toContainText(e2eAdmin.email);
  await page.getByTestId("retry-run").click();
  await expect(page.getByTestId("action-status")).toContainText("Retry queued");
  await expect(page.getByTestId("run-history")).toContainText("Retried");

  await page.getByRole("link", { name: "Open the new run" }).click();
  await expect(page.getByTestId("run-status-tag")).toContainText("Queued");
  await expect(
    page.getByRole("link", { name: "Open the run this retried" }),
  ).toBeVisible();
  // The retry is queued, so retrying the same work again is refused.
  const again = await page.request.post(
    `/api/admin/activity/${retryRunId}/retry`,
  );
  expect(again.status()).toBe(409);
});

test("the admin can cancel a queued run", async ({ browser }) => {
  const page = await openAdmin(browser, `/admin/activity/${cancelRunId}`);
  await expect(page.getByTestId("retry-unavailable")).toBeVisible();
  await page.getByTestId("cancel-run").click();
  await expect(page.getByTestId("action-status")).toContainText("Cancelled");
  await expect(page.getByTestId("run-status-tag")).toContainText("Cancelled");
  await expect(page.getByTestId("cancel-run")).toHaveCount(0);
  await expect(page.getByTestId("run-history")).toContainText("Cancelled");
});

test("the admin can mark a stuck run failed", async ({ browser }) => {
  const page = await openAdmin(browser, `/admin/activity/${stuckRunId}`);
  await expect(page.getByTestId("run-status-tag")).toContainText("Stuck");
  await expect(page.getByTestId("run-log")).toContainText(
    "Seeded: sending notices",
  );
  await page.getByTestId("mark-failed-run").click();
  await expect(page.getByTestId("action-status")).toContainText(
    "Marked failed",
  );
  await expect(page.getByTestId("run-status-tag")).toContainText("Failed");
  await expect(page.getByTestId("mark-failed-run")).toHaveCount(0);
  await expect(page.getByTestId("run-history")).toContainText("Marked failed");
});

test("the admin queues each background job from Activity and cannot duplicate active work", async ({
  browser,
}) => {
  test.setTimeout(90_000);
  const page = await openAdmin(browser, "/admin/activity");
  const runs = page.getByTestId("activity-runs");
  await expect(runs).toContainText(
    "Seeded source failure: timeout talking to the government site",
  );
  await expect(runs).toContainText("Paused by budget");

  await page.getByTestId("run-imports").click();
  await expect(page.getByTestId("run-status")).toContainText("import");
  await page.getByTestId("run-transcripts").click();
  await expect(page.getByTestId("run-status")).toContainText(
    "Transcript search queued",
  );
  await expect(runs).toContainText("All recordings");
  await page.getByTestId("run-links").click();
  await expect(page.getByTestId("run-status")).toContainText(
    "Link check queued",
  );
  await expect(runs).toContainText("All links");
  expect((await page.request.post("/api/admin/jobs/links")).status()).toBe(409);
});

test("Activity filters runs by kind and status", async ({ browser }) => {
  const page = await openAdmin(browser, "/admin/activity");
  await page.getByLabel("Kind").selectOption("import");
  await page.getByLabel("Status").selectOption("problems");
  await page.getByRole("button", { name: "Apply filters" }).click();
  await expect(page).toHaveURL(/kind=import&status=problems/u);
  const runs = page.getByTestId("activity-runs");
  await expect(runs).toContainText("Seeded source failure");
  await expect(runs).not.toContainText("Seeded transcription failure");
});

test("the admin pauses and resumes a schedule, and the Overview says so", async ({
  browser,
}) => {
  const page = await openAdmin(browser, "/admin/schedule");
  const imports = page.getByTestId("schedule-imports");
  await expect(imports).toContainText("4 times a day");
  await expect(imports).toContainText("Next run");
  await page.getByTestId("pause-imports").click();
  await expect(page.getByTestId("schedule-status")).toContainText(
    "Imports paused",
  );
  await expect(imports).toContainText("Paused by");
  await expect(imports).toContainText("Skipped while paused");

  await page.goto("/admin", { waitUntil: "networkidle" });
  await expect(page.getByTestId("needs-attention")).toContainText("Imports");
  await page
    .getByTestId("needs-attention")
    .getByRole("link", { name: "Imports", exact: true })
    .click();
  await expect(page).toHaveURL(/\/admin\/schedule$/u);
  await page.getByTestId("pause-imports").click();
  await expect(page.getByTestId("schedule-status")).toContainText(
    "Imports resumed",
  );
  await expect(page.getByTestId("schedule-imports")).not.toContainText(
    "Paused by",
  );
});

test("the admin navigation folds into a menu on a phone", async ({
  browser,
}) => {
  const page = await openAdminPage(browser, adminState);
  await page.setViewportSize({ width: 375, height: 800 });
  await page.goto("/admin", { waitUntil: "networkidle" });
  const menu = page.getByRole("button", { name: "Admin menu" });
  await expect(menu).toHaveAttribute("aria-expanded", "false");
  await menu.click();
  await expect(menu).toHaveAttribute("aria-expanded", "true");
  await page
    .getByTestId("admin-nav")
    .getByRole("link", { name: "Activity" })
    .click();
  await expect(page).toHaveURL(/\/admin\/activity$/u);
});

test("the admin work pages pass accessibility checks", async ({ browser }) => {
  test.setTimeout(90_000);
  const page = await openAdminPage(browser, adminState);
  await expectAdminAccessible(page, "light");
  await expectAdminAccessible(page, "dark");
});
