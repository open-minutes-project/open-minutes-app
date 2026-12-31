/** Saved meetings and moments: saving, listing, removing, and privacy. */
import { expect, test, type Page } from "@playwright/test";

import { expectAccessible } from "./admin-helpers.ts";
import { finishSignIn, signInAsReader } from "./reader-helpers.ts";

/** A meeting with two transcripts, from e2e/fixtures/reading.sql. */
const policyId = "meeting_01ma30ev2vft7tde4b9kb6kaac";
const policy = `/meetings/${policyId}`;
const machine = "artifact_01ma30ev37fyf8kr8w9gxwwyys";
const paragraph = `#t-${machine}-70000`;
const moment = `${policy}?transcript=${machine}${paragraph}`;

const address = (name: string) =>
  `e2e-saved-${name}-${Date.now()}-${process.pid}@example.org`;
const saveMeeting = (page: Page) =>
  page.getByRole("button", { name: "Save meeting" });
const savedMeeting = (page: Page) =>
  page.getByRole("button", { name: "Saved meeting (press to remove)" });
const saveMoment = (page: Page) =>
  page.getByRole("button", { name: "Save this moment at 1:10" });
const savedMoment = (page: Page) =>
  page.getByRole("button", { name: "Saved moment at 1:10 (press to remove)" });
const rows = (page: Page) =>
  page.getByRole("list", { name: "Your saved items" }).locator("> li");

let visitors = 0;
/**
 * Headers that give a visitor their own address, since the site lets
 * each try only ten recovery codes in 15 minutes.
 * @returns The headers.
 */
const ownAddress = () => ({
  "cf-connecting-ip": `203.0.113.${(process.pid + ++visitors) % 250}`,
});

test.beforeEach(async ({ page }) => {
  await page.setExtraHTTPHeaders(ownAddress());
});

/**
 * How far a page scrolls sideways.
 * @param page The page.
 * @returns Pixels past the edge of the screen; 0 or less for none.
 */
async function overflow(page: Page): Promise<number> {
  return await page.evaluate(
    () => document.documentElement.scrollWidth - globalThis.innerWidth,
  );
}

test("someone saves a moment with the keyboard and opens it from the list", async ({
  page,
}) => {
  await signInAsReader(page, address("keyboard"));
  await page.goto(`${policy}?transcript=${machine}`, {
    waitUntil: "networkidle",
  });
  const time = page.locator(paragraph).getByRole("link", { name: /1:10$/u });
  await time.focus();
  await page.keyboard.press("Tab");
  await expect(saveMoment(page)).toBeFocused();
  await expectAccessible(page);
  await page.keyboard.press("Enter");
  await expect(savedMoment(page)).toBeFocused();
  await expect(page.locator(paragraph)).toContainText("Saved moment");

  await page.goto("/account");
  await page
    .getByRole("link", { name: "See your saved meetings and moments" })
    .click();
  await expect(rows(page)).toHaveCount(1);
  await expect(rows(page)).toContainText("1:10");
  await page.getByRole("link", { name: "Moment at 1:10" }).click();
  await expect(page).toHaveURL(new RegExp(`${paragraph}$`, "u"));
  await expect(page.locator(paragraph)).toBeInViewport();

  // The address names it, so its control is already there.
  await savedMoment(page).click();
  await expect(saveMoment(page)).toBeVisible();
  await page.goto("/saved");
  await expect(page.getByText("You haven't saved anything yet")).toBeVisible();
});

test("someone saves a moment by touch at phone width", async ({ browser }) => {
  const context = await browser.newContext({
    viewport: { width: 320, height: 640 },
    hasTouch: true,
    isMobile: true,
    extraHTTPHeaders: ownAddress(),
  });
  const page = await context.newPage();
  await signInAsReader(page, address("phone"));
  await page.goto(`${policy}?transcript=${machine}`, {
    waitUntil: "networkidle",
  });
  await expect(page.getByText("Tap a paragraph to save")).toBeVisible();
  await page.locator(paragraph).locator("p").last().tap();
  await saveMoment(page).tap();
  await expect(savedMoment(page)).toBeVisible();
  expect(await overflow(page)).toBeLessThanOrEqual(0);

  await page.goto("/saved");
  await expect(rows(page)).toHaveCount(1);
  expect(await overflow(page)).toBeLessThanOrEqual(0);
  await page.getByRole("link", { name: "Moment at 1:10" }).tap();
  await expect(page.locator(paragraph)).toBeInViewport();
  await context.close();
});

test("a visitor signs in and comes back to the same paragraph", async ({
  page,
}) => {
  await page.goto(moment, { waitUntil: "networkidle" });
  await page.getByRole("link", { name: "Save this moment at 1:10" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Sign in to save meetings and moments",
  );
  await finishSignIn(page, address("visitor"));
  await expect(page).toHaveURL(
    new RegExp(`\\?transcript=${machine}${paragraph}$`, "u"),
  );
  await expect(page.locator(paragraph)).toBeInViewport();
  await saveMoment(page).click();
  await expect(savedMoment(page)).toBeVisible();
});

test("the list shows meetings and moments, and passes axe", async ({
  page,
}) => {
  await signInAsReader(page, address("list"));
  await page.goto(policy, { waitUntil: "networkidle" });
  await saveMeeting(page).click();
  await expect(savedMeeting(page)).toBeVisible();
  const change = async (form: Record<string, string>) =>
    await page.request.post("/api/saved", { data: { saved: "1", ...form } });
  await change({ meeting: policyId, transcript: machine, start: "70000" });
  // Later than anything said, as after a transcript was redone.
  await change({ meeting: policyId, transcript: machine, start: "99999000" });
  // The paragraph after this one is where it opens.
  await change({ meeting: policyId, transcript: machine, start: "69000" });
  const missing = await change({
    meeting: "meeting_00000000000000000000000000",
  });
  expect(await missing.json()).toEqual({ outcome: "missing" });

  const response = await page.goto("/saved");
  expect(response?.headers()["cache-control"]).toBe("private, no-store");
  expect(response?.headers()["x-robots-tag"]).toBe("noindex");
  await expect(rows(page)).toHaveCount(1);
  await expect(page.getByRole("link", { name: "Moment at 1:10" })).toHaveCount(
    2,
  );
  await expect(rows(page)).toContainText("the transcript has changed");
  await page.emulateMedia({ colorScheme: "light" });
  await expectAccessible(page);
  await page.emulateMedia({ colorScheme: "dark" });
  await expectAccessible(page);

  await page.getByRole("link", { name: "Open the meeting" }).click();
  await expect(page.getByRole("main")).toContainText(
    "The moment you saved can't be found in it any more.",
  );
  await expectAccessible(page);
});

test("saving a meeting works without JavaScript", async ({ browser }) => {
  const context = await browser.newContext({
    javaScriptEnabled: false,
    extraHTTPHeaders: ownAddress(),
  });
  const page = await context.newPage();
  await signInAsReader(page, address("plain"));
  await page.goto(policy);
  await saveMeeting(page).click();
  // The address never says what was saved.
  await expect(page).toHaveURL(new RegExp(`${policy}/[^?]+$`, "u"));
  await expect(savedMeeting(page)).toBeVisible();
  await page.goto("/saved");
  await rows(page)
    .getByRole("button", { name: /^Remove/u })
    .click();
  await expect(page.getByRole("main").getByRole("status")).toContainText(
    "Removed",
  );
  await expect(rows(page)).toHaveCount(0);
  await context.close();
});

test("nobody else sees what someone saved", async ({ page, browser }) => {
  await signInAsReader(page, address("owner"));
  await page.goto(policy, { waitUntil: "networkidle" });
  await saveMeeting(page).click();
  await expect(savedMeeting(page)).toBeVisible();
  const own = await page.goto(policy);
  expect(own?.headers()["cache-control"]).toBe("private, no-store");

  const context = await browser.newContext({ extraHTTPHeaders: ownAddress() });
  const visitor = await context.newPage();
  await visitor.goto(policy);
  await expect(
    visitor.getByRole("link", { name: "Save meeting" }),
  ).toBeVisible();
  await visitor.goto("/saved");
  await expect(visitor.getByRole("heading", { level: 1 })).toHaveText(
    "Sign in to see what you saved",
  );
  const answers = await Promise.all(
    ["", `/meetings/${policyId}`].map((path) =>
      context.request.get(`/api/saved${path}`),
    ),
  );
  expect(answers.map((answer) => answer.status())).toEqual([401, 401]);
  const posted = await context.request.post("/saved/change", {
    form: { meeting: policyId, saved: "1" },
    maxRedirects: 0,
  });
  expect(posted.headers().location).toBe(
    `/sign-in?next=${encodeURIComponent(policy)}`,
  );
  await context.close();
});
