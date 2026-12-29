import { expect, test } from "@playwright/test";

const missing = "/meetings/meeting_00000000000000000000000000/nothing";
const body =
  "/bodies/body_01m9nvzyrnf25txmtaj79548ze/housing-authority-board-of-commissioners";
const meetingApi = "**/api/meetings/meeting_01m9nx1hnafqv8dves3c34zq0m";

for (const { path, heading } of [
  { path: missing, heading: "Meeting not found" },
  { path: "/no-such-page", heading: "Page not found" },
]) {
  test(`${path} says "${heading}" once, in the site's own page`, async ({
    page,
  }) => {
    const response = await page.goto(path);
    expect(response?.status()).toBe(404);
    await expect(page).toHaveTitle(`${heading} | Open Minutes Project`);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(heading);
    await expect(page.getByText(heading)).toHaveCount(1);
    await expect(page.getByRole("main")).not.toContainText("no-such-page");
    await expect(page.getByRole("banner")).toBeVisible();
    await expect(page.getByRole("contentinfo")).toBeVisible();
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute(
      "content",
      "noindex",
    );
    await expect(page.locator('link[rel="canonical"]')).toHaveCount(0);
  });
}

test("an error page keeps the visitor's saved theme from the first paint", async ({
  page,
  context,
  baseURL,
}) => {
  await context.addCookies([{ name: "theme", value: "dark", url: baseURL! }]);
  const response = await page.goto(missing);
  expect(await response?.text()).toMatch(/<html[^>]*data-theme="dark"/u);
});

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false });

  test("a missing page still leads somewhere", async ({ page }) => {
    await page.goto(missing);
    const main = page.getByRole("main");
    await main.getByLabel("Place or public body").fill("Clackamas");
    await main.getByRole("button", { name: "Find" }).click();
    await expect(page).toHaveURL(/\/find\?q=Clackamas/u);
  });
});

test("a link to a missing meeting shows the page, and Back leaves it", async ({
  page,
}) => {
  await page.route(meetingApi, (route) =>
    route.fulfill({ status: 404, json: { statusCode: 404 } }),
  );
  await page.goto(body, { waitUntil: "networkidle" });
  await page.getByTestId("latest-meeting").getByRole("link").click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Meeting not found",
  );
  await expect(page.getByRole("main")).toBeFocused();
  await expect(page.getByRole("main").getByRole("status")).toHaveText(
    "Meeting not found",
  );
  await expect(page.locator('link[rel="canonical"]')).toHaveCount(0);
  await page.goBack();
  await expect(page.getByRole("heading", { level: 1 })).toContainText(
    "Housing Authority Board of Commissioners",
  );
});

test("a failed lookup is never called missing, and can be tried again", async ({
  page,
}) => {
  await page.route(meetingApi, (route) =>
    route.fulfill({
      status: 500,
      json: { statusCode: 500, statusMessage: "D1_ERROR: locked" },
    }),
  );
  await page.goto(body, { waitUntil: "networkidle" });
  await page.getByTestId("latest-meeting").getByRole("link").click();
  const main = page.getByRole("main");
  await expect(main.getByRole("heading", { level: 1 })).toHaveText(
    "Something went wrong on our side",
  );
  await expect(main).not.toContainText(/not found|D1_ERROR/u);
  await main.getByRole("link", { name: "Go to the home page" }).click();
  await expect(main.getByRole("heading", { level: 1 })).toContainText(
    "What did they decide?",
  );
  await page.goBack();
  await main.getByRole("link", { name: "Try again" }).click();
  // Reloading asks the server, which can still find it.
  await expect(main.getByRole("heading", { level: 1 })).toContainText(
    "Business Meeting, December 3, 2026",
  );
});
