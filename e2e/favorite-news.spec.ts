/** "What's new": what the site lately found for someone's favorites. */
import { expect, test, type Page } from "@playwright/test";

import { expectAccessible, signInAsAdmin } from "./admin-helpers.ts";
import { signInAsReader } from "./reader-helpers.ts";

const board =
  "/bodies/body_01kcfedjcqfnks02fx6bwnf6d2/zz-e2e-directory-board-24";
const hearing = "meeting_01mb0n0000000000000000dx01";

const address = (name: string) =>
  `e2e-news-${name}-${Date.now()}-${process.pid}@example.org`;
const entries = (page: Page) =>
  page.getByRole("list", { name: /^Found /u }).locator("> li");
const marks = (page: Page) => page.getByText("New", { exact: true });

/**
 * Adds the board to favorites.
 * @param page The page, signed in.
 * @returns Nothing.
 */
async function addBoard(page: Page): Promise<void> {
  await page.goto(board);
  await page.getByRole("button", { name: "Add to favorites" }).click();
  await expect(
    page.getByRole("button", { name: "Favorite (press to remove)" }),
  ).toBeVisible();
}

test("a second visit marks only what arrived since the first", async ({
  page,
  browser,
}) => {
  await signInAsReader(page, address("visits"));
  await addBoard(page);
  await page.goto("/favorites/new", { waitUntil: "networkidle" });
  await expect(entries(page).first()).toBeVisible();
  await expect(marks(page)).toHaveCount(0);

  const admin = await (await browser.newContext()).newPage();
  await signInAsAdmin(admin, "/admin");
  await admin.goto(`/records/suggest?about=${hearing}`, {
    waitUntil: "networkidle",
  });
  await admin.getByLabel("What is it?").selectOption("agenda");
  await admin
    .getByLabel("Web address")
    .fill(`https://example.org/agenda-${Date.now()}.pdf`);
  await admin.getByRole("button", { name: "Add record" }).click();
  await expect(admin).toHaveURL(/\?changed=/u);
  await admin.context().close();

  await page.goto("/favorites/new");
  await expect(marks(page)).toHaveCount(1);
  const newest = entries(page).first();
  await expect(newest).toContainText("Dredging Hearing");
  await expect(newest).toContainText("New");
  await expect(newest).toContainText("Added: Agenda");
  // Opening a meeting and coming back keeps the mark.
  await newest.getByRole("link").first().click();
  await expect(page).toHaveURL(/\/meetings\//u);
  await page.goBack();
  await expect(marks(page)).toHaveCount(1);
});

test("the page groups finds by day and folds a long one", async ({ page }) => {
  await signInAsReader(page, address("days"));
  await page.goto("/favorites/new");
  await expect(page.getByText("You have no favorites yet")).toBeVisible();
  await expectAccessible(page);

  await addBoard(page);
  await page.goto("/");
  await page
    .getByRole("region", { name: "Your favorites" })
    .getByRole("link", { name: "See what's new" })
    .click();
  await expect(page).toHaveURL("/favorites/new");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "What's new",
  );
  await page.goto("/favorites");
  await page.getByRole("link", { name: "See what's new" }).click();
  await expect(page).toHaveURL("/favorites/new");

  const response = await page.goto("/favorites/new");
  expect(response?.headers()["cache-control"]).toBe("private, no-store");
  expect(response?.headers()["x-robots-tag"]).toBe("noindex");
  const cancelled = entries(page).filter({ hasText: "Fee Workshop" });
  await expect(cancelled).toContainText("Cancelled");
  await expect(cancelled).toContainText(
    "ZZ E2E Directory Board 24, Clackamas County",
  );
  await expect(cancelled).toContainText("Added: Meeting listing");
  await expect(
    page.getByRole("link", { name: /^2 more meetings/u }),
  ).toHaveAttribute("href", board);
  await expect(page.getByText("Founding Meeting")).toHaveCount(0);

  await page.emulateMedia({ colorScheme: "light" });
  await expectAccessible(page);
  await page.emulateMedia({ colorScheme: "dark" });
  await expectAccessible(page);
  await page.setViewportSize({ width: 320, height: 640 });
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - globalThis.innerWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
});

test("only someone signed in sees the page", async ({ page, request }) => {
  await page.goto("/favorites/new");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Sign in to see what's new",
  );
  expect((await request.get("/api/favorites/news")).status()).toBe(401);
});
