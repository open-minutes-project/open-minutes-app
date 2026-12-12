import { expect, test } from "@playwright/test";

test("home page renders the site name read from D1", async ({ page }) => {
  await page.goto("/");
  await expect(
    page.getByRole("heading", { level: 1, name: "Public Meetings" }),
  ).toBeVisible();
  await expect(page.getByTestId("db-status")).toHaveText(
    "Connected to the database.",
  );
});
