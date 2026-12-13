import { expect, test } from "@playwright/test";

test("the sidebar shows the current jurisdiction and marks the page", async ({
  page,
}) => {
  await page.goto("/bodies/body_01m9nvzyrnf25txmsjrdjbrec4/coverage");
  const nav = page.getByRole("navigation", { name: "Main" });
  await expect(
    nav.getByRole("link", { name: "Clackamas County", exact: true }),
  ).toBeVisible();
  await expect(
    nav.getByRole("link", { name: "Board of County Commissioners" }),
  ).toBeVisible();
  await expect(
    nav.getByRole("link", { name: "Record coverage" }),
  ).toHaveAttribute("aria-current", "page");
  // Only this jurisdiction's bodies: the site may hold thousands.
  await expect(
    nav.getByRole("link", { name: "WES Board of Directors" }),
  ).toHaveCount(0);
});

test("a meeting opens the body that convened it", async ({ page }) => {
  await page.goto(
    "/meetings/meeting_01m9nx1hnafqv8dves3c34zq0m/business-meeting-2026-12-03",
  );
  const nav = page.getByRole("navigation", { name: "Main" });
  await expect(
    nav.getByRole("list", { name: "Board of County Commissioners pages" }),
  ).toBeVisible();
});

test("pages outside a jurisdiction list no bodies", async ({ page }) => {
  await page.goto("/search");
  const nav = page.getByRole("navigation", { name: "Main" });
  await expect(nav.getByRole("link")).toHaveCount(3);
});
