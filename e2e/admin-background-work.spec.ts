import { expect, test, type Page } from "@playwright/test";

import { e2eAdmin } from "../playwright.config.ts";
import { expectAccessible, signInAsAdmin } from "./admin-helpers.ts";

/**
 * Checks the Background work console for accessibility in one color scheme.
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
  await expect(page.getByTestId("background-work")).toBeVisible();
  await expectAccessible(page);
}

test("the admin queues each background job, sees outcomes and cannot duplicate active work", async ({
  page,
}) => {
  test.setTimeout(90_000);
  await signInAsAdmin(page, "/admin");
  await expect(page.getByRole("heading", { level: 3 })).toHaveText([
    "Imports",
    "Transcriptions",
    "Link checks",
  ]);
  const recentImports = page.getByTestId("recent-imports");
  await expect(recentImports).toContainText(
    "Seeded source failure: timeout talking to the government site",
  );
  await expect(recentImports).toContainText(e2eAdmin.email);
  await recentImports.locator("details summary").first().click();
  await expect(recentImports.locator("details").first()).toContainText(
    "Seeded source failure",
  );
  await expect(page.getByTestId("recent-transcriptions")).toContainText(
    "Paused by budget",
  );
  await expect(page.getByTestId("current-transcriptions")).toContainText(
    "E2E Transcription Active",
  );

  await page.getByTestId("run-imports").click();
  await expect(page.getByTestId("imports-status")).toContainText("import");
  await expect(page.getByTestId("imports-active")).toBeVisible();
  await expect(page.getByTestId("current-imports")).toContainText("Queued");
  await page.getByTestId("run-transcripts").click();
  await expect(page.getByTestId("transcripts-status")).toContainText(
    "Transcript search queued",
  );
  await expect(page.getByTestId("transcripts-active")).toBeVisible();
  await expect(page.getByTestId("current-transcriptions")).toContainText(
    "All recordings",
  );
  await page.getByTestId("run-links").click();
  await expect(page.getByTestId("links-status")).toContainText(
    "Link check queued",
  );
  await expect(page.getByTestId("links-active")).toBeVisible();
  await expect(page.getByTestId("current-links")).toContainText("All links");
  expect((await page.request.post("/api/admin/jobs/links")).status()).toBe(409);

  await expectAdminAccessible(page, "light");
  await expectAdminAccessible(page, "dark");
});
