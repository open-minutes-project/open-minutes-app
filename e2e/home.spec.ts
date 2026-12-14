import { expect, test } from "@playwright/test";

test("home page renders the site name read from D1", async ({ page }) => {
  await page.goto("/");
  await expect(
    page.getByRole("heading", { level: 1, name: "What did they decide?" }),
  ).toBeVisible();
  await expect(page.getByRole("main")).toContainText("Open Minutes Project");
  await expect(page.getByTestId("site-name")).toHaveAttribute(
    "data-from-db",
    "true",
  );
});

test("pages name openminutesproject.org as canonical", async ({ page }) => {
  await page.goto("/search");
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
    "href",
    "https://openminutesproject.org/search",
  );
  await expect(page).toHaveTitle(/Open Minutes Project$/u);
});
