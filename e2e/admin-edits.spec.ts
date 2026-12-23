import { expect, test, type BrowserContext } from "@playwright/test";

import {
  adminBodyId,
  adminBodyPath,
  adminMeetingId,
  adminMeetingPath,
  adminParentBodyName,
  adminPlaceId,
  adminPlacePath,
  adminRunId,
  expectAdminLinks,
  expectImproveLinks,
  expectPagesAccessible,
  expectParentCycleRejected,
  fillBodyEdit,
  fillJurisdictionEdit,
  fillMeetingEdit,
  gotoEditPage,
  openAdminPage,
  originalBody,
  originalMeeting,
  originalPlace,
} from "./admin-edits-helpers.ts";
import { signInAsAdmin } from "./admin-helpers.ts";

let adminState: Awaited<ReturnType<BrowserContext["storageState"]>>;

test.describe.configure({ mode: "serial" });

test("admin edit APIs refuse visitors", async ({ request }) => {
  const paths = [
    `/api/admin/meetings/${adminMeetingId}`,
    `/api/admin/bodies/${adminBodyId}`,
    `/api/admin/jurisdictions/${adminPlaceId}`,
  ];
  const statuses = await Promise.all(
    paths.flatMap((path) => [
      request.get(path).then((response) => response.status()),
      request.put(path, { data: {} }).then((response) => response.status()),
    ]),
  );
  expect(statuses).toEqual(paths.flatMap(() => [401, 401]));
});

test("an admin sees one Admin section on each record page", async ({
  page,
}) => {
  test.setTimeout(90_000);
  await page.goto("/admin/sign-in", { waitUntil: "networkidle" });
  await signInAsAdmin(page, "/admin");
  adminState = await page.context().storageState();

  await page.goto(adminMeetingPath);
  await expectAdminLinks(page, [
    "Edit meeting details",
    "Add a missing record",
    "Add a news article",
  ]);
  await expectImproveLinks(page, ["Report a problem"]);

  await page.goto(adminBodyPath);
  await expectAdminLinks(page, [
    "Edit body details",
    "Add a recording channel",
    "Add a news article",
  ]);
  await expectImproveLinks(page, ["Report a problem"]);

  await page.goto(adminPlacePath);
  await expectAdminLinks(page, ["Edit place details"]);
  await expectImproveLinks(page, ["Suggest a public body"]);
});

test("an admin edits a meeting, with validation and a canonical redirect", async ({
  browser,
}) => {
  test.setTimeout(90_000);
  const page = await openAdminPage(browser, adminState);
  await gotoEditPage(page, `/admin/meetings/${adminMeetingId}/edit`);
  await fillMeetingEdit(page, "08:45");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByRole("alert")).toContainText(
    "end time must not be before the start time",
  );
  await expect(page.getByLabel("Title", { exact: true })).toHaveValue(
    `E2E Business Meeting ${adminRunId}`,
  );
  await page.getByLabel("End time (optional)", { exact: true }).fill("10:45");
  await page.getByRole("button", { name: "Save changes" }).click();
  await page.waitForURL((url) =>
    url.pathname.startsWith(
      `/meetings/${adminMeetingId}/e2e-business-meeting-${adminRunId}`,
    ),
  );
  const newPath = new URL(page.url()).pathname;
  await expect(page.getByRole("heading", { level: 1 })).toContainText(
    `E2E Business Meeting ${adminRunId}`,
  );
  await expect(
    page.getByText("Closed to the public", { exact: true }).first(),
  ).toBeVisible();
  const saved = await (
    await page.request.get(`/api/admin/meetings/${adminMeetingId}`)
  ).json();
  expect(saved).toMatchObject({
    status: "rescheduled",
    startAt: "2026-12-04T14:15:00Z",
    endAt: "2026-12-04T15:45:00Z",
    timeZone: "America/New_York",
    location: "Remote",
    closed: true,
    url: "https://example.org/e2e-meeting",
  });
  await page.goto(adminMeetingPath);
  await expect(page).toHaveURL(newPath);
  const restored = await page.request.put(
    `/api/admin/meetings/${adminMeetingId}`,
    { data: originalMeeting },
  );
  expect(restored.ok()).toBe(true);
  expect((await restored.json()).path).toBe(adminMeetingPath);
});

test("an admin edits a jurisdiction and its old slug redirects", async ({
  browser,
}) => {
  const page = await openAdminPage(browser, adminState);
  await gotoEditPage(page, `/admin/jurisdictions/${adminPlaceId}/edit`);
  const newName = `E2E Renamed Place ${adminRunId}`;
  await fillJurisdictionEdit(page, newName);
  await page.getByRole("button", { name: "Save changes" }).click();
  await page.waitForURL((url) =>
    url.pathname.startsWith(
      `/jurisdictions/${adminPlaceId}/e2e-renamed-place-${adminRunId}`,
    ),
  );
  const newPath = new URL(page.url()).pathname;
  await expect(page.getByRole("main").getByRole("status")).toContainText(
    "Saved. The change is live",
  );
  await expect(page.getByRole("heading", { level: 1 })).toContainText(newName);
  await expect(
    page.getByRole("definition").filter({ hasText: "City or town" }),
  ).toBeVisible();
  await page.goto(adminPlacePath);
  await expect(page).toHaveURL(newPath);
  const restored = await page.request.put(
    `/api/admin/jurisdictions/${adminPlaceId}`,
    { data: originalPlace },
  );
  expect(restored.ok()).toBe(true);
  expect((await restored.json()).path).toBe(adminPlacePath);
});

test("an admin edits a body and cannot choose a descendant as parent", async ({
  browser,
}) => {
  const page = await openAdminPage(browser, adminState);
  await gotoEditPage(page, `/admin/bodies/${adminBodyId}/edit`);
  const newName = `E2E Renamed Board ${adminRunId}`;
  await fillBodyEdit(page, newName);
  await page.getByRole("button", { name: "Save changes" }).click();
  await page.waitForURL((url) =>
    url.pathname.startsWith(
      `/bodies/${adminBodyId}/e2e-renamed-board-${adminRunId}`,
    ),
  );
  const newPath = new URL(page.url()).pathname;
  await expect(page.getByRole("main").getByRole("status")).toContainText(
    "Saved. The change is live",
  );
  await expect(page.getByRole("heading", { level: 1 })).toContainText(newName);
  await expect(
    page.getByRole("definition").filter({ hasText: adminParentBodyName }),
  ).toBeVisible();
  await page.goto(adminBodyPath);
  await expect(page).toHaveURL(newPath);

  await expectParentCycleRejected(page);
  const restored = await page.request.put(`/api/admin/bodies/${adminBodyId}`, {
    data: originalBody,
  });
  expect(restored.ok()).toBe(true);
  expect((await restored.json()).path).toBe(adminBodyPath);
});

test("admin edit pages and Admin sections meet WCAG 2.2 AA in both themes", async ({
  browser,
}) => {
  test.setTimeout(90_000);
  const page = await openAdminPage(browser, adminState);
  await expectPagesAccessible(page, [
    adminMeetingPath,
    adminBodyPath,
    adminPlacePath,
    `/admin/meetings/${adminMeetingId}/edit`,
    `/admin/bodies/${adminBodyId}/edit`,
    `/admin/jurisdictions/${adminPlaceId}/edit`,
  ]);
});
