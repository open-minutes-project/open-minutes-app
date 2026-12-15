import { expect, test } from "@playwright/test";

// A phone-sized screen (iPhone 15). Pages must fit it without sideways
// scrolling, and the header must leave room for the page.
test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

const pages = [
  "/",
  "/bodies",
  "/bodies?q=ZZ+E2E&dissolved=1&page=2",
  "/jurisdictions",
  "/jurisdictions/jurisdiction_01m9nvzyrmf25txmqrqmgdywqe/clackamas-county",
  "/bodies/body_01m9nvzyrnf25txmtaj79548ze/housing-authority-board-of-commissioners",
  "/bodies/body_01m9nvzyrnf25txmvrys5agerp/school-board",
  "/bodies/body_01m9nvzyrnf25txmsjrdjbrec4/coverage",
  "/meetings/meeting_01m9nx1hnafqv8dves3c34zq0m/business-meeting-2026-12-03",
  "/people/person_01m9nxjx1re7grhsn2rqs12h3f/craig-roberts",
  "/search?q=bridge&body=body_01m9nvzyrnf25txmtaj79548ze",
];

for (const path of pages) {
  test(`${path} fits a phone screen`, async ({ page }) => {
    await page.goto(path);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
  });
}

test("the header stays short on a scoped page", async ({ page }) => {
  await page.goto(
    "/meetings/meeting_01m9nx1hnafqv8dves3c34zq0m/business-meeting-2026-12-03",
  );
  const header = await page.getByRole("banner").boundingBox();
  expect(header?.height).toBeLessThan(260);
});

test("tables become one card per row, each cell labelled", async ({ page }) => {
  await page.goto("/jurisdictions");
  const table = page.getByRole("table", { name: "All places" });
  await expect(table.getByRole("columnheader").first()).not.toBeInViewport();
  const label = await table
    .getByRole("cell")
    .first()
    .evaluate((cell) => getComputedStyle(cell, "::before").content);
  expect(label).toBe('"Type"');
});

test("the body directory uses cards on a phone", async ({ page }) => {
  await page.goto("/bodies");
  const table = page.getByRole("table", { name: "All public bodies" });
  await expect(table.getByRole("columnheader").first()).not.toBeInViewport();
  const label = await table
    .getByRole("cell")
    .first()
    .evaluate((cell) => getComputedStyle(cell, "::before").content);
  expect(label).toBe('"Type"');
});

test("breadcrumbs show one link back up", async ({ page }) => {
  await page.goto(
    "/bodies/body_01m9nvzyrnf25txmtaj79548ze/housing-authority-board-of-commissioners",
  );
  const crumbs = page.getByRole("navigation", { name: "Breadcrumb" });
  await expect(crumbs.getByRole("link")).toHaveCount(1);
  await expect(crumbs.getByRole("link")).toHaveText("Bodies");
});

test("a meeting's sections stay in reach while reading", async ({ page }) => {
  await page.goto(
    "/meetings/meeting_01m9nx1hnafqv8dves3c34zq0m/business-meeting-2026-12-03",
  );
  // The agenda is folded away above the transcript, not after it.
  const agenda = page.locator("#agenda");
  await expect(agenda).not.toHaveAttribute("open");
  const bar = page.getByRole("navigation", {
    name: "Sections of this meeting",
  });
  await page.locator("#transcript").scrollIntoViewIfNeeded();
  await page.mouse.wheel(0, 400);
  await expect(bar).toBeInViewport();
  await bar.getByRole("link", { name: /^Agenda/u }).click();
  await expect(agenda).toHaveAttribute("open");
  await expect(agenda.getByText("Roll Call")).toBeInViewport();
});

test("a link to an agenda item opens the agenda", async ({ page }) => {
  await page.goto("/search?q=bridge&body=body_01m9nvzyrnf25txmtaj79548ze");
  const hit = page
    .locator('a[href*="/meetings/"][href*="#agenda_item_"]')
    .first();
  const href = await hit.getAttribute("href");
  await page.goto(href!);
  const id = href!.split("#")[1]!;
  await expect(page.locator("#agenda")).toHaveAttribute("open");
  await expect(page.locator(`[id="${id}"]`)).toBeInViewport();
});
