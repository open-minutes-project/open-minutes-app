import { expect, test, type Page } from "@playwright/test";

import { signInAsAdmin } from "./admin-helpers.ts";

// A phone-sized screen (iPhone 15). Pages must fit it without sideways
// scrolling, and the header must leave room for the page.
test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

const pages = [
  "/",
  "/find?q=Clackamas",
  "/find?show=bodies",
  "/find?show=bodies&q=ZZ+E2E&dissolved=1&page=2",
  "/find?show=places&state=or",
  "/jurisdictions/jurisdiction_01m9nvzyrmf25txmqrqmgdywqe/clackamas-county",
  "/bodies/body_01m9nvzyrnf25txmtaj79548ze/housing-authority-board-of-commissioners",
  "/bodies/body_01m9nvzyrnf25txmvrys5agerp/school-board",
  "/bodies/body_01m9nvzyrnf25txmsjrdjbrec4/coverage",
  "/meetings/meeting_01m9nx1hnafqv8dves3c34zq0m/business-meeting-2026-12-03",
  "/search?q=bridge&body=body_01m9nvzyrnf25txmtaj79548ze",
  "/api-docs",
  "/bodies/body_01mbph0ne0ehsatgeevxc31dt0",
  "/meetings/meeting_01mbph0ne0ehsatgeevxc31dt1",
];
/** The body and meeting with long names, from `fixtures/mobile.sql`. */
const longBody = "/bodies/body_01mbph0ne0ehsatgeevxc31dt0";
const longMeeting = "/meetings/meeting_01mbph0ne0ehsatgeevxc31dt1";

/**
 * How far the page runs past the screen.
 * @param page The page, loaded.
 * @returns Pixels, or 0 when it fits.
 */
function overflow(page: Page): Promise<number> {
  return page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
}

for (const path of pages) {
  test(`${path} fits a phone screen`, async ({ page }) => {
    expect((await page.goto(path))!.status()).toBe(200);
    expect(await overflow(page)).toBeLessThanOrEqual(0);
    await page.setViewportSize({ width: 320, height: 640 });
    expect(await overflow(page)).toBeLessThanOrEqual(0);
  });
}

test("the header takes two rows on a 360px phone", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await page.goto(longMeeting);
  const header = await page.getByRole("banner").boundingBox();
  expect(header!.height).toBeLessThanOrEqual(120);
});

test("the back arrow stays beside a long link", async ({ page }) => {
  await page.goto(longMeeting);
  const crumbs = page.getByRole("navigation", { name: "Breadcrumb" });
  const link = (await crumbs.getByRole("link").boundingBox())!;
  const bar = (await crumbs.boundingBox())!;
  // Nothing above the link, though it takes two lines.
  expect(link.height).toBeGreaterThan(50);
  expect(link.y - bar.y).toBeLessThan(4);
});

test("later meetings line up, whatever their dates", async ({ page }) => {
  await page.goto(longBody);
  await page.getByText("3 later meetings").click();
  const links = page.locator(".next-meeting__later").getByRole("link");
  await expect(links).toHaveCount(3);
  const lefts = await links.evaluateAll((all) =>
    all.map((a) => Math.round(a.getBoundingClientRect().left)),
  );
  expect(new Set(lefts).size).toBe(1);
});

test("the State field shows its whole choice", async ({ page }) => {
  for (const width of [320, 390, 430]) {
    // oxlint-disable-next-line no-await-in-loop -- one page, resized
    await page.setViewportSize({ width, height: 844 });
    // oxlint-disable-next-line no-await-in-loop -- see above
    await page.goto("/find?show=bodies");
    // oxlint-disable-next-line no-await-in-loop -- see above
    const spare = await page.getByLabel("State").evaluate((field) => {
      const style = getComputedStyle(field);
      const pen = document.createElement("canvas").getContext("2d")!;
      pen.font = style.font;
      return (
        field.clientWidth -
        Number(style.paddingLeft.replace("px", "")) -
        Number(style.paddingRight.replace("px", "")) -
        pen.measureText("All states and DC").width
      );
    });
    expect(spare).toBeGreaterThanOrEqual(0);
  }
});

test("admin forms and filters fit a phone screen", async ({ page }) => {
  await signInAsAdmin(page, "/admin/sources");
  expect(await overflow(page)).toBeLessThanOrEqual(0);
  await page.goto("/admin/bodies/body_01m9nvzyrnf25txmtaj79548ze/edit");
  await expect(page.getByLabel("Parent body")).toBeVisible();
  expect(await overflow(page)).toBeLessThanOrEqual(0);
});

test("the header is short, and the same height on every page", async ({
  page,
}) => {
  const heights: number[] = [];
  for (const path of ["/find", pages[6]!, pages[9]!, pages[10]!]) {
    // oxlint-disable-next-line no-await-in-loop -- one page visits each
    await page.goto(path);
    // oxlint-disable-next-line no-await-in-loop -- see above
    const header = await page.getByRole("banner").boundingBox();
    heights.push(header!.height);
  }
  expect(new Set(heights).size).toBe(1);
  expect(heights[0]).toBeLessThanOrEqual(120);
});

test("the search menu fits a narrow phone", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto(pages[9]!);
  await page.getByRole("search").first().locator("summary").click();
  await expect(page.getByRole("checkbox", { name: /Board/u })).toBeVisible();
  expect(await overflow(page)).toBeLessThanOrEqual(0);
});

test("tables become one card per row, each cell labelled", async ({ page }) => {
  await page.goto("/find?show=bodies");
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

test("a meeting's views stay in reach while reading", async ({ page }) => {
  await page.goto(
    "/meetings/meeting_01m9nx1hnafqv8dves3c34zq0m/business-meeting-2026-12-03",
    { waitUntil: "networkidle" },
  );
  const bar = page.getByRole("navigation", { name: "Views of this meeting" });
  await page.locator("#transcript").scrollIntoViewIfNeeded();
  await page.mouse.wheel(0, 700);
  await expect(bar).toBeInViewport();
  await bar.getByRole("link", { name: /^Agenda/u }).click();
  // From far down the transcript, the agenda opens at its start.
  await expect(page.getByText("Roll Call")).toBeInViewport();
});

test("a link to an agenda item opens the agenda", async ({ page }) => {
  await page.goto("/search?q=bridge&body=body_01m9nvzyrnf25txmtaj79548ze");
  const hit = page
    .locator('a[href*="/meetings/"][href*="#agenda_item_"]')
    .first();
  const href = await hit.getAttribute("href");
  await page.goto(href!);
  const id = href!.split("#")[1]!;
  await expect(page.locator(`[id="${id}"]`)).toBeInViewport();
  await expect(page.locator("#transcript")).toBeHidden();
});

test("the transcript starts on the first screen", async ({ page }) => {
  await page.goto("/meetings/meeting_01ma30ev3bkq7d2xw9s4tnc6hz");
  const words = page.getByText("Good afternoon. I am calling to order");
  const box = (await words.boundingBox())!;
  // The first line of it, at least.
  expect(box.y + 24).toBeLessThanOrEqual(844);
});

test("the missing records summary is one small table", async ({ page }) => {
  await page.goto("/bodies/body_01m9nvzyrnf25txmsjrdjbrec4/coverage");
  const summary = page.getByRole("region", {
    name: "Found and missing, by record",
  });
  await expect(
    summary.getByRole("columnheader", { name: "Missing" }),
  ).toBeVisible();
  const box = (await summary.boundingBox())!;
  expect(box.height).toBeLessThan(400);
  // Nothing to scroll sideways.
  expect(
    await summary.evaluate((el) => el.scrollWidth - el.clientWidth),
  ).toBeLessThanOrEqual(0);
});
