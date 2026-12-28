import { expect, test, type Page } from "@playwright/test";

/**
 * The home page's section of meetings near the visitor.
 * @param page The page.
 * @returns Its locator.
 */
const near = (page: Page) =>
  page.getByRole("region", { name: /^(?:Near|Meetings) /u });

test("a picked place shows its county's meetings and can be changed", async ({
  page,
  context,
  baseURL,
}) => {
  await context.addCookies([
    { name: "place", value: "or~Happy%20Valley", url: baseURL! },
  ]);
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "Near Happy Valley, Oregon" }),
  ).toBeVisible();
  await expect(near(page)).toContainText("Showing the place you picked.");
  await expect(
    near(page).getByRole("link", { name: "Clackamas County", exact: true }),
  ).toHaveAttribute("href", /^\/jurisdictions\/.*clackamas-county$/u);
  await expect(
    near(page).locator('a[href^="/meetings/"]').first(),
  ).toBeVisible();

  // The finder starts from the same place.
  const finder = page.getByRole("search", { name: "Places" });
  const finderState = finder.getByLabel("State");
  await expect(finderState).toHaveValue("or");
  await expect(finder.getByPlaceholder("Try Happy Valley")).toBeVisible();

  await page.getByRole("button", { name: "Change place" }).click();
  await expect(page.getByLabel("Your state")).toBeFocused();
  await page.getByLabel("Your state").selectOption("tx");
  await page.getByLabel("Your city or town").fill("Austin");
  await page.getByRole("button", { name: "Show meetings" }).click();
  await expect(
    page.getByRole("heading", { name: "Meetings in Texas" }),
  ).toBeVisible();
  await expect(
    near(page).getByRole("link", { name: "Find Austin" }),
  ).toHaveAttribute("href", "/find?q=Austin&state=tx");
  await expect(finderState).toHaveValue("tx");
  await expect(finder.getByPlaceholder("Try Austin")).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Change place" }),
  ).toBeFocused();
});

test("a community without a government isn't called untracked", async ({
  page,
  context,
  baseURL,
}) => {
  // Named for its county, which places it.
  await context.addCookies([
    { name: "place", value: "or~Clackamas", url: baseURL! },
  ]);
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "Near Clackamas, Oregon" }),
  ).toBeVisible();
  await expect(near(page)).not.toContainText("We don’t track");

  // Nothing says which county this one is in.
  await page.getByRole("button", { name: "Change place" }).click();
  await page.getByLabel("Your city or town").fill("Boring");
  await page.getByRole("button", { name: "Show meetings" }).click();
  await expect(
    page.getByRole("heading", { name: "Meetings in Oregon" }),
  ).toBeVisible();
  await expect(near(page)).toContainText(
    "We couldn’t tell which county Boring is in",
  );
  await expect(near(page)).not.toContainText("We don’t track");
});

test("a pick outlives the page until it's forgotten", async ({
  page,
  context,
  baseURL,
}) => {
  await context.addCookies([
    { name: "place", value: "tx~Austin", url: baseURL! },
  ]);
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "Meetings in Texas" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Change place" }).click();
  await page.getByRole("button", { name: "Guess my location" }).click();
  await expect(near(page)).not.toContainText("the place you picked");
  const cookies = await context.cookies();
  expect(cookies.map((c) => c.name)).not.toContain("place");
});

test("the finder keeps a state chosen before the location is known", async ({
  page,
}) => {
  const answer = Promise.withResolvers<void>();
  await page.route("**/api/nearby", async (route) => {
    await answer.promise;
    await route.fulfill({
      json: {
        place: { state: "or", city: "Bend" },
        picked: false,
        scope: "state",
        cityFound: true,
        total: 0,
        places: [],
        upcoming: [],
        recent: [],
      },
    });
  });
  await page.goto("/");
  const finder = page.getByRole("search", { name: "Places" });
  await finder.getByLabel("State").selectOption("mo");
  answer.resolve();
  await expect(finder.getByPlaceholder("Try Bend")).toBeVisible();
  await expect(finder.getByLabel("State")).toHaveValue("mo");
});

test("a search that finds nothing in one state offers every state", async ({
  page,
}) => {
  await page.goto("/find?q=Kansas+City&state=or");
  await page.getByRole("link", { name: "Search every state" }).click();
  await expect(page).toHaveURL(/\/find\?q=Kansas(?:\+|%20)City$/u);
  await expect(
    page.getByRole("heading", { name: "City of Kansas City" }).first(),
  ).toBeVisible();
});

test("an unknown location asks for a state", async ({ page }) => {
  await page.route("**/api/nearby", (route) =>
    route.fulfill({ json: { place: null } }),
  );
  await page.goto("/");
  await expect(near(page)).toContainText("Pick a state");
  await page.unroute("**/api/nearby");
  await page.getByLabel("Your state").selectOption("or");
  await page.getByRole("button", { name: "Show meetings" }).click();
  await expect(
    page.getByRole("heading", { name: "Meetings in Oregon" }),
  ).toBeVisible();
});

test("the served page names no place, and the answer is never cached", async ({
  request,
}) => {
  const headers = { cookie: "place=or~Happy%20Valley" };
  const html = await (await request.get("/", { headers })).text();
  expect(html).not.toContain("Happy Valley");
  const answer = await request.get("/api/nearby", { headers });
  expect(answer.headers()["cache-control"]).toBe("private, no-store");
  expect(await answer.json()).toMatchObject({
    place: { state: "or", city: "Happy Valley" },
    picked: true,
    scope: "local",
  });
});

test.describe("home without JavaScript", () => {
  test.use({ javaScriptEnabled: false });
  test("leaves out the section it can't fill", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByText("Looking for meetings near you")).toBeHidden();
  });
});
