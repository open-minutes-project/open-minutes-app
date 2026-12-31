/** Saved searches: saving, listing, counting what's new, and privacy. */
import { expect, test, type Browser, type Page } from "@playwright/test";

import { expectAccessible } from "./admin-helpers.ts";
import { finishSignIn, signInAsReader } from "./reader-helpers.ts";

const board = "body_01m9nvzyrnf25txmsjrdjbrec4";
const filtered = `/search?q=bridge&body=${board}&transcript=yes&from=2026-12-01`;

const address = (name: string) =>
  `e2e-searches-${name}-${Date.now()}-${process.pid}@example.org`;
const saveButton = (page: Page) =>
  page.getByRole("button", { name: "Save this search" });
const rows = (page: Page) =>
  page.getByRole("list", { name: "Your saved searches" }).locator("> li");
const notice = (page: Page) => page.getByRole("main").getByRole("status");

let visitors = 0;
/**
 * Headers that give a visitor their own address, since the site lets
 * each try only ten recovery codes in 15 minutes.
 * @returns The headers.
 */
const ownAddress = () => ({
  "cf-connecting-ip": `198.51.100.${(process.pid + ++visitors) % 250}`,
});

test.beforeEach(async ({ page }) => {
  await page.setExtraHTTPHeaders(ownAddress());
});

/**
 * Saves a search from its results.
 * @param page The page, signed in.
 * @param path The search.
 * @returns Nothing.
 */
async function save(page: Page, path: string): Promise<void> {
  await page.goto(path);
  await saveButton(page).click();
  await expect(
    page.getByRole("link", { name: "See your saved searches" }),
  ).toBeVisible();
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

test("a visitor signs in from a search, saves it, opens it and removes it", async ({
  page,
}) => {
  await page.goto(filtered);
  await expect(page.getByText("Saving leaves out the dates.")).toBeVisible();
  await page.getByRole("link", { name: "Save this search" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Sign in to save your search",
  );
  await finishSignIn(page, address("visitor"));
  await expect(page).toHaveURL(filtered);

  await saveButton(page).click();
  await expect(page).toHaveURL(filtered);
  const list = page.getByRole("link", { name: "See your saved searches" });
  await expect(list).toBeVisible();
  // The same search with other spacing and case, and without the dates.
  await page.goto(`/search?q=++BRIDGE&body=${board}&transcript=yes`);
  await expect(list).toBeVisible();
  await list.click();

  await expect(rows(page)).toHaveCount(1);
  await expect(rows(page)).toContainText(
    "In Board of County Commissioners, Clackamas County · Only meetings with transcripts",
  );
  // The test server's records were all found today.
  const fresh = rows(page).getByRole("link", { name: /\d+ new this week/u });
  const [n] = /\d+/u.exec((await fresh.textContent()) ?? "") ?? [];
  await fresh.click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    new RegExp(`^${n} results? for “bridge”$`, "u"),
  );
  await page
    .getByRole("link", { name: "Remove filter: found in the last 7 days" })
    .click();
  await expect(page).not.toHaveURL(/found=/u);

  await page.goto("/searches");
  await rows(page).getByRole("link", { name: "bridge", exact: true }).click();
  await expect(page).toHaveURL(
    `/search?q=bridge&body=${board}&transcript=yes&sort=newest`,
  );
  await page.goto("/searches");
  await rows(page)
    .getByRole("button", { name: /^Remove bridge, In Board/u })
    .click();
  await expect(notice(page)).toContainText("Search removed");
  await expect(page.getByText("You have no saved searches yet")).toBeVisible();
});

test("the list is private and accessible, and links from the account page", async ({
  page,
}) => {
  await signInAsReader(page, address("list"));
  await page.getByRole("link", { name: "See your saved searches" }).click();
  await expect(page.getByText("You have no saved searches yet")).toBeVisible();
  await expectAccessible(page);
  await save(page, "/search?q=bridge&type=agenda");
  await save(page, "/search?q=%22no+such+words%22");
  const search = await page.goto("/search?q=bridge&type=agenda");
  expect(search?.headers()["cache-control"]).toBe("private, no-store");
  await expectAccessible(page);

  const response = await page.goto("/searches");
  expect(response?.headers()["cache-control"]).toBe("private, no-store");
  expect(response?.headers()["x-robots-tag"]).toBe("noindex");
  await expect(rows(page).first()).toContainText("no such words");
  await expect(rows(page).first()).toContainText("Nothing new this week");
  await expect(rows(page).nth(1)).toContainText("Only agendas");
  await expect(
    page.getByRole("banner").locator('a[aria-current="page"]'),
  ).toHaveText("Your account");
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

test("a row still works when its count fails or its body is gone", async ({
  page,
}) => {
  await signInAsReader(page, address("broken"));
  await save(page, "/search?q=bridge");
  await save(page, `/search?q=zoning&body=${board}`);
  await page.route("**/api/searches/*/new", (route) =>
    route.fulfill({ status: 500 }),
  );
  await page.route("**/api/searches", async (route) => {
    const response = await route.fetch();
    const text = await response.text();
    await route.fulfill({
      response,
      body: text.replace(/"name":"Board of[^"]*"/u, '"name":null'),
    });
  });
  // Opened from another page once it's hydrated, so the browser asks for the
  // list, not the server.
  await page.goto("/account", { waitUntil: "networkidle" });
  await page.getByRole("link", { name: "See your saved searches" }).click();
  await expect(
    rows(page)
      .first()
      .getByRole("link", { name: "See what's new this week for bridge" }),
  ).toHaveAttribute("href", "/search?q=bridge&sort=newest&found=week");
  await expect(rows(page).nth(1)).toContainText(
    "The public body this search was limited to is no longer on this site",
  );
  await expect(rows(page).nth(1).getByRole("link")).toHaveCount(0);
});

test("saving works without JavaScript, and nobody else sees it", async ({
  browser,
}) => {
  const [first, second, visitor] = await Promise.all(
    [0, 1, 2].map(() => withoutScripts(browser)),
  );
  await signInAsReader(first!, address("first"));
  await signInAsReader(second!, address("second"));
  await save(first!, "/search?q=bridge");
  await second!.goto("/search?q=bridge");
  await expect(saveButton(second!)).toBeVisible();
  await second!.goto("/searches");
  await expect(
    second!.getByText("You have no saved searches yet"),
  ).toBeVisible();

  await first!.goto("/searches");
  await expect(
    rows(first!).getByRole("link", { name: "See what's new this week" }),
  ).toBeVisible();
  const id = await rows(first!).locator('input[name="id"]').inputValue();
  const theirs = await second!.request.get(`/api/searches/${id}/new`);
  expect(theirs.status()).toBe(404);
  await second!.request.post("/searches/remove", { form: { id } });
  await first!.reload();
  await expect(rows(first!)).toHaveCount(1);

  await visitor!.goto("/searches");
  await expect(visitor!.getByRole("heading", { level: 1 })).toHaveText(
    "Sign in to see your saved searches",
  );
  const { request } = visitor!;
  const answers = await Promise.all(
    ["", "/match?q=bridge", `/${id}/new`].map((path) =>
      request.get(`/api/searches${path}`),
    ),
  );
  expect(answers.map((answer) => answer.status())).toEqual([401, 401, 401]);
  await Promise.all(
    [first, second, visitor].map((page) => page!.context().close()),
  );
});

test("a page left open since before signing out leads to signing in", async ({
  request,
}) => {
  const posted = await request.post("/searches/save", {
    form: { search: "/search?q=bridge" },
    maxRedirects: 0,
  });
  expect(posted.status()).toBe(303);
  expect(posted.headers().location).toBe(
    `/sign-in?next=${encodeURIComponent("/search?q=bridge")}`,
  );
});

test("the site says why a search wasn't saved", async ({ page }) => {
  await signInAsReader(page, address("refused"));
  const post = async (search: string) =>
    await page.request.post("/searches/save", {
      form: { search },
      maxRedirects: 0,
    });
  const refused = await Promise.all(
    ["/account", "/search?q=%2C", "/search?q=a&body=body_gone"].map(
      async (search) => await post(search),
    ),
  );
  expect(refused.map((answer) => answer.status())).toEqual([400, 400, 404]);
  // A body that isn't here can't be saved, so the page doesn't offer it.
  await page.goto("/search?q=a&body=body_gone");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(saveButton(page)).toHaveCount(0);

  for (let i = 0; i < 20; i++) {
    // oxlint-disable-next-line no-await-in-loop -- one after another, to fill it
    const answer = await post(`/search?q=word${i}`);
    expect(answer.headers().location).toBe(`/search?q=word${i}`);
  }
  await page.goto("/search?q=one+more");
  await saveButton(page).click();
  await expect(notice(page)).toContainText("up to 20");
  await page.goto("/searches?error=limit");
  await expect(notice(page)).toContainText("Wait an hour");
});
