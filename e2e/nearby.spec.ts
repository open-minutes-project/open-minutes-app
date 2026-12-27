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
  await expect(
    page.getByRole("button", { name: "Change place" }),
  ).toBeFocused();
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
