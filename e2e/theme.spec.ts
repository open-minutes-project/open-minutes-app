import { AxeBuilder } from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

const canvas = () =>
  getComputedStyle(document.body).getPropertyValue("background-color");
const dark = "rgb(19, 20, 22)";
const light = "rgb(255, 255, 255)";

test("dark mode follows the device until a visitor picks one", async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/");
  const colors = page.getByRole("group", { name: "Colors" });
  await expect(colors.getByRole("button", { name: "Device" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  expect(await page.evaluate(canvas)).toBe(light);

  await colors.getByRole("button", { name: "Dark" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  expect(await page.evaluate(canvas)).toBe(dark);

  // The server renders the pick, so the first paint is already dark.
  await page.goto("/search");
  expect(await page.evaluate(canvas)).toBe(dark);
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  expect(results.violations).toEqual([]);

  await page
    .getByRole("group", { name: "Colors" })
    .getByRole("button", { name: "Device" })
    .click();
  await expect(page.locator("html")).not.toHaveAttribute("data-theme", /./u);
  expect(await page.evaluate(canvas)).toBe(light);
});

test("light overrides a dark device", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("/");
  expect(await page.evaluate(canvas)).toBe(dark);
  await page
    .getByRole("group", { name: "Colors" })
    .getByRole("button", { name: "Light" })
    .click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  expect(await page.evaluate(canvas)).toBe(light);
});

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false });

  test("the theme form posts and returns to the page", async ({ page }) => {
    await page.emulateMedia({ colorScheme: "light" });
    await page.goto("/search?q=bridge");
    await page
      .getByRole("group", { name: "Colors" })
      .getByRole("button", { name: "Dark" })
      .click();
    await expect(page).toHaveURL(/\/search\?q=bridge$/u);
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    expect(await page.evaluate(canvas)).toBe(dark);
  });
});

test("the footer links to the main pages and the source code", async ({
  page,
}) => {
  await page.goto("/");
  const links = page.getByRole("navigation", { name: "Footer" });
  await expect(links.getByRole("link")).toHaveText([
    "Find",
    "Search",
    "Public API documentation",
    "Privacy",
    "Source code",
  ]);
  await expect(
    links.getByRole("link", { name: "Source code" }),
  ).toHaveAttribute(
    "href",
    "https://github.com/open-minutes-project/open-minutes-app",
  );
});
