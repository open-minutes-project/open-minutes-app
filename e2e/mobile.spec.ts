import { expect, test } from "@playwright/test";

// A phone-sized screen (iPhone 15). Pages must fit it without sideways
// scrolling, and the header must leave room for the page.
test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

const pages = [
  "/",
  "/jurisdictions",
  "/jurisdictions/jurisdiction_01m9nvzyrmf25txmqrqmgdywqe/clackamas-county",
  "/bodies/body_01m9nvzyrnf25txmtaj79548ze/housing-authority-board-of-commissioners",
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
  const table = page.getByRole("table", { name: "All jurisdictions" });
  await expect(table.getByRole("columnheader").first()).not.toBeInViewport();
  const label = await table
    .getByRole("cell")
    .first()
    .evaluate((cell) => getComputedStyle(cell, "::before").content);
  expect(label).toBe('"Kind"');
});

test("breadcrumbs show one link back up", async ({ page }) => {
  await page.goto(
    "/bodies/body_01m9nvzyrnf25txmtaj79548ze/housing-authority-board-of-commissioners",
  );
  const crumbs = page.getByRole("navigation", { name: "Breadcrumb" });
  await expect(crumbs.getByRole("link")).toHaveCount(1);
  await expect(crumbs.getByRole("link")).toHaveText(
    "Housing Authority of Clackamas County",
  );
});
