/** Shared steps for the authenticated admin edit specs. */
import {
  expect,
  type Browser,
  type BrowserContext,
  type Page,
} from "@playwright/test";

import { expectAccessible } from "./admin-helpers.ts";

export const adminMeetingId = "meeting_01m9nx1hnafqv8dves3c34zq0m";
export const adminMeetingPath = `/meetings/${adminMeetingId}/business-meeting-2026-12-03`;
export const adminPlaceId = "jurisdiction_01m9nvzyrmf25txmqrqmgdywqe";
export const adminPlacePath = `/jurisdictions/${adminPlaceId}/clackamas-county`;
export const adminBodyId = "body_01m9nvzyrnf25txmtaj79548ze";
export const adminBodyPath = `/bodies/${adminBodyId}/housing-authority-board-of-commissioners`;
export const adminParentBodyId = "body_01m9nvzyrnf25txmsjrdjbrec4";
export const adminParentBodyName = "Board of County Commissioners";
export const adminRunId = Date.now();

export const originalMeeting = {
  title: "Business Meeting",
  status: "held",
  timeZone: "America/Los_Angeles",
  date: "2026-12-03",
  time: "10:00",
  endDate: "",
  endTime: "",
  location: "2051 Kaen Road #409, Oregon City",
  closed: false,
  url: "https://www.clackamas.us/meetings/bcc/business/2026-12-03",
};

export const originalPlace = {
  name: "Clackamas County",
  classification: "county",
  description: "",
  url: "https://www.clackamas.us",
  timeZone: "America/Los_Angeles",
  foundingDate: "",
  dissolutionDate: "",
};

export const originalBody = {
  name: "Housing Authority Board of Commissioners",
  classification: "board",
  description:
    "The Board of County Commissioners sitting as the Housing Authority's board. Its business is part of Board of County Commissioners meetings.",
  url: "https://www.clackamas.us/housingauthority/housing-authority-of-clackamas-county-board",
  foundingDate: "",
  dissolutionDate: "",
  parentId: "",
};

/**
 * Opens a browser page signed in as the e2e admin, reusing the saved session.
 * @param browser The browser.
 * @param state The saved admin storage state.
 * @returns The signed-in page.
 */
export async function openAdminPage(
  browser: Browser,
  state: Awaited<ReturnType<BrowserContext["storageState"]>>,
): Promise<Page> {
  const context = await browser.newContext({ storageState: state });
  return context.newPage();
}

/**
 * Opens an admin edit page once Nuxt has hydrated its form controls.
 * @param page The browser page.
 * @param path The admin edit path.
 * @returns Nothing.
 */
export async function gotoEditPage(page: Page, path: string): Promise<void> {
  await page.goto(path, { waitUntil: "networkidle" });
}

/**
 * Checks the admin navigation's links and that each action occurs once.
 * @param page The loaded page.
 * @param links The expected admin action names in order.
 * @returns Nothing.
 */
export async function expectAdminLinks(
  page: Page,
  links: string[],
): Promise<void> {
  const nav = page.getByRole("navigation", { name: "Admin", exact: true });
  await expect(nav).toBeVisible();
  await expect(nav.getByRole("link")).toHaveText(links);
  await Promise.all(
    links.map((name) =>
      expect(page.getByRole("link", { name, exact: true })).toHaveCount(1),
    ),
  );
}

/**
 * Checks the visitor-facing controls an admin still sees on a page.
 * @param page The loaded page.
 * @param links The expected Improve this page links.
 * @returns Nothing.
 */
export async function expectImproveLinks(
  page: Page,
  links: string[],
): Promise<void> {
  const nav = page.getByRole("navigation", { name: "Improve this page" });
  await expect(nav.getByRole("link")).toHaveText(links);
}

/**
 * Fills every editable field in the meeting admin form.
 * @param page The meeting edit page.
 * @param endTime The end time to enter.
 * @returns Nothing.
 */
export async function fillMeetingEdit(
  page: Page,
  endTime: string,
): Promise<void> {
  await page
    .getByLabel("Title", { exact: true })
    .fill(`E2E Business Meeting ${adminRunId}`);
  await page.getByLabel("Status", { exact: true }).selectOption("rescheduled");
  await page
    .getByLabel("Time zone", { exact: true })
    .selectOption("America/New_York");
  await page.getByLabel("Start date", { exact: true }).fill("2026-12-04");
  await page.getByLabel("Start time", { exact: true }).fill("09:15");
  await page
    .getByLabel("End date (optional)", { exact: true })
    .fill("2026-12-04");
  await page.getByLabel("End time (optional)", { exact: true }).fill(endTime);
  await page.getByLabel("Where (optional)", { exact: true }).fill("Remote");
  await page.getByLabel("Closed to the public", { exact: true }).check();
  await page
    .getByLabel("Official page URL (optional)", { exact: true })
    .fill("https://example.org/e2e-meeting");
}

/**
 * Fills every editable field in the jurisdiction admin form.
 * @param page The jurisdiction edit page.
 * @param newName The new place name.
 * @returns Nothing.
 */
export async function fillJurisdictionEdit(
  page: Page,
  newName: string,
): Promise<void> {
  await page.getByLabel("Name", { exact: true }).fill(newName);
  await page.getByLabel("Type", { exact: true }).selectOption("city");
  await page
    .getByLabel("Description (optional)", { exact: true })
    .fill("Edited by the e2e admin.");
  await page
    .getByLabel("Official website (optional)", { exact: true })
    .fill("https://example.org/edited-place");
  await page
    .getByLabel("Time zone", { exact: true })
    .selectOption("America/Chicago");
  await page
    .getByLabel("Founded date (optional)", { exact: true })
    .fill("1888-02-03");
  await page
    .getByLabel("Dissolved date (optional)", { exact: true })
    .fill("2025");
}

/**
 * Fills every editable field in the seeded body admin form.
 * @param page The body edit page.
 * @param newName The new body name.
 * @returns Nothing.
 */
export async function fillBodyEdit(page: Page, newName: string): Promise<void> {
  await page.getByLabel("Name", { exact: true }).fill(newName);
  await page.getByLabel("Type", { exact: true }).selectOption("commission");
  await page
    .getByLabel("Description (optional)", { exact: true })
    .fill("Edited body.");
  await page
    .getByLabel("Official website (optional)", { exact: true })
    .fill("https://example.org/edited-body");
  await page
    .getByLabel("Founded date (optional)", { exact: true })
    .fill("1990");
  await page
    .getByLabel("Dissolved date (optional)", { exact: true })
    .fill("2025-06");
  await page
    .getByLabel("Parent body (optional)", { exact: true })
    .selectOption(adminParentBodyId);
}

/**
 * Checks that the parent edit form omits a descendant and the API rejects it.
 * @param page A signed-in admin page.
 * @returns Nothing.
 */
export async function expectParentCycleRejected(page: Page): Promise<void> {
  await gotoEditPage(page, `/admin/bodies/${adminParentBodyId}/edit`);
  await expect(
    page
      .getByLabel("Parent body (optional)", { exact: true })
      .locator(`option[value="${adminBodyId}"]`),
  ).toHaveCount(0);
  const cycle = await page.request.put(
    `/api/admin/bodies/${adminParentBodyId}`,
    {
      data: {
        name: adminParentBodyName,
        classification: "board",
        description: "",
        url: "",
        foundingDate: "",
        dissolutionDate: "",
        parentId: adminBodyId,
      },
    },
  );
  expect(cycle.status()).toBe(422);
  expect((await cycle.json()).data.errors.parentId).toContain("descendants");
}

/**
 * Runs axe on each page in both device color schemes.
 * @param page A signed-in page.
 * @param paths The pages to check.
 * @returns Nothing.
 */
export async function expectPagesAccessible(
  page: Page,
  paths: string[],
): Promise<void> {
  for (const colorScheme of ["light", "dark"] as const) {
    // oxlint-disable-next-line no-await-in-loop -- each scheme applies to every later navigation
    await page.emulateMedia({ colorScheme });
    for (const path of paths) {
      // oxlint-disable-next-line no-await-in-loop -- one page checks each URL in a fixed order
      await page.goto(path);
      // oxlint-disable-next-line no-await-in-loop -- axe must inspect the loaded page
      await expectAccessible(page);
    }
  }
}
