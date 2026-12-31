/** Favorite public bodies: adding, listing, removing, and keeping them private. */
import { expect, test, type Browser, type Page } from "@playwright/test";

import { expectAccessible } from "./admin-helpers.ts";
import { finishSignIn, signInAsReader } from "./reader-helpers.ts";

/** Meets next in 2036, and last met in 2026. */
const board = {
  id: "body_01kcfedjcsebarhwb31asygras",
  name: "ZZ E2E Directory Board 26",
  path: "/bodies/body_01kcfedjcsebarhwb31asygras/zz-e2e-directory-board-26",
};
const former = "/bodies/body_01kcfedjctesgrfwe4n7gxqrfj/zz-e2e-former-board-01";
/** Has minutes and other records. */
const council = "/bodies/body_01m9nvzyrnf25txmv53yycr8b6/city-council";

const address = (name: string) =>
  `e2e-favorites-${name}-${Date.now()}-${process.pid}@example.org`;
const addButton = (page: Page) =>
  page.getByRole("button", { name: "Add to favorites" });
const favoriteButton = (page: Page) =>
  page.getByRole("button", { name: "Favorite (press to remove)" });
const rows = (page: Page) =>
  page.getByRole("list", { name: "Your favorites" }).locator("> li");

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
 * Adds a body from its page.
 * @param page The page, signed in.
 * @param path The body's page.
 * @returns Nothing.
 */
async function add(page: Page, path: string): Promise<void> {
  await page.goto(path);
  await addButton(page).click();
  await expect(favoriteButton(page)).toBeVisible();
}

/**
 * Opens a page that runs no scripts.
 * @param browser The browser.
 * @returns The page.
 */
async function withoutScripts(browser: Browser): Promise<Page> {
  const context = await browser.newContext({
    javaScriptEnabled: false,
    extraHTTPHeaders: ownAddress(),
  });
  return await context.newPage();
}

test("a visitor signs in from a body's page, adds it, and removes it", async ({
  page,
}) => {
  await page.goto(board.path);
  await page.getByRole("link", { name: "Add to favorites" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Sign in to save favorites",
  );
  await finishSignIn(page, address("visitor"));
  await expect(page).toHaveURL(board.path);

  await addButton(page).click();
  await expect(favoriteButton(page)).toBeVisible();
  // The address never says what was added.
  await expect(page).toHaveURL(board.path);
  await favoriteButton(page).click();
  await expect(addButton(page)).toBeVisible();
});

test("the list shows each body's meetings and records, soonest first", async ({
  page,
}) => {
  await signInAsReader(page, address("list"));
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "Your favorites" }),
  ).toHaveCount(0);

  await page.goto("/account");
  await page.getByRole("link", { name: "See your favorite" }).click();
  await expect(page.getByText("You have no favorites yet")).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Find a public body" }),
  ).toHaveAttribute("href", "/find?show=bodies");
  await expectAccessible(page);

  await add(page, former);
  await add(page, council);
  await add(page, board.path);
  const response = await page.goto("/favorites");
  expect(response?.headers()["cache-control"]).toBe("private, no-store");
  expect(response?.headers()["x-robots-tag"]).toBe("noindex");
  await expect(rows(page)).toHaveCount(3);
  // The council's only meeting ahead is cancelled, so it isn't put first.
  await expect(rows(page).first()).toContainText(board.name);
  await expect(rows(page).first()).toContainText("Clackamas County");
  await expect(rows(page).first()).toContainText("Next meeting: Budget Vote");
  await expect(rows(page).first()).toContainText(
    "Latest meeting: Evening Hearing",
  );
  await expect(rows(page).nth(1)).toContainText("City Council");
  await expect(rows(page).nth(2)).toContainText("Former Board 01 Dissolved");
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

test("the home page shows the favorites' next meetings", async ({ page }) => {
  await signInAsReader(page, address("home"));
  await add(page, board.path);
  const response = await page.goto("/");
  expect(response?.headers()["cache-control"]).toBe("private, no-store");
  const section = page.getByRole("region", { name: "Your favorites" });
  await expect(section.locator('a[href^="/meetings/"]')).toHaveCount(2);
  await expect(section).not.toContainText("Work Session");
  await expectAccessible(page);
  await section.getByRole("link", { name: "See all your favorites" }).click();
  await expect(page).toHaveURL("/favorites");
  // In-app navigation finds the state too.
  await rows(page).getByRole("link", { name: board.name }).click();
  await expect(favoriteButton(page)).toBeVisible();
});

test("favorites work without JavaScript", async ({ browser }) => {
  const page = await withoutScripts(browser);
  await signInAsReader(page, address("plain"));
  await add(page, board.path);
  await add(page, former);
  await page.goto("/favorites");
  await rows(page)
    .getByRole("button", { name: `Remove ${board.name}, Clackamas County` })
    .click();
  await expect(page.getByRole("main").getByRole("status")).toContainText(
    "Removed from favorites",
  );
  await expect(rows(page)).toHaveCount(1);
  await page.goto(former);
  await favoriteButton(page).click();
  await expect(addButton(page)).toBeVisible();
  await page.context().close();
});

test("nobody else sees someone's favorites", async ({ browser }) => {
  const [first, second, visitor] = await Promise.all(
    [0, 1, 2].map(() => withoutScripts(browser)),
  );
  await signInAsReader(first!, address("first"));
  await signInAsReader(second!, address("second"));
  await add(first!, board.path);

  await second!.goto(board.path);
  await expect(addButton(second!)).toBeVisible();
  await second!.goto("/favorites");
  await expect(second!.getByText("You have no favorites yet")).toBeVisible();

  await visitor!.goto(board.path);
  await expect(
    visitor!.getByRole("link", { name: "Add to favorites" }),
  ).toBeVisible();
  await visitor!.goto("/favorites");
  await expect(visitor!.getByRole("heading", { level: 1 })).toHaveText(
    "Sign in to see your favorites",
  );
  const { request } = visitor!;
  const answers = await Promise.all(
    ["", "/ids", "/upcoming"].map((path) =>
      request.get(`/api/favorites${path}`),
    ),
  );
  expect(answers.map((answer) => answer.status())).toEqual([401, 401, 401]);
  // A page left open since before signing out leads back to signing in.
  const posted = await request.post("/favorites/change", {
    form: { body: board.id, favorite: "1" },
    maxRedirects: 0,
  });
  expect(posted.status()).toBe(303);
  expect(posted.headers().location).toBe(
    `/sign-in?next=${encodeURIComponent(board.path)}`,
  );
  await Promise.all(
    [first, second, visitor].map((page) => page!.context().close()),
  );
});

test("the page says why a favorite wasn't added", async ({ page }) => {
  await signInAsReader(page, address("full"));
  await page.goto("/favorites?error=full");
  await expect(page.getByRole("main").getByRole("status")).toContainText(
    "up to 200",
  );
  await page.goto("/favorites?error=limit");
  await expect(page.getByRole("main").getByRole("status")).toContainText(
    "Wait an hour",
  );
  const missing = await page.request.post("/favorites/change", {
    form: { body: "body_00000000000000000000000000", favorite: "1" },
  });
  expect(missing.status()).toBe(404);
});
