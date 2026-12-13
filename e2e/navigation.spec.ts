import { expect, test } from "@playwright/test";

const bcc = "body_01m9nvzyrnf25txmsjrdjbrec4";
const meeting = "meeting_01m9nx1hnafqv8dves3c34zq0m";

// The search bar is a plain GET form, so these run without JavaScript.
test.use({ javaScriptEnabled: false });

test("a body page scopes the search bar to that body", async ({ page }) => {
  await page.goto(`/bodies/${bcc}/coverage`);
  const search = page.getByRole("search").first();
  const scope = search.getByRole("group", { name: "Search only within" });
  await expect(
    scope.getByRole("checkbox", { name: /Board of County Commissioners/u }),
  ).toBeChecked();
  await search.getByLabel("Search for").fill("bridge");
  await search.getByRole("button", { name: "Search" }).click();
  await expect(page).toHaveURL(new RegExp(`[?&]body=${bcc}`, "u"));
  await expect(
    page.getByRole("heading", { name: "2 results for “bridge”" }),
  ).toBeVisible();
});

test("a meeting page searches that meeting, and unticking widens it", async ({
  page,
}) => {
  await page.goto(`/meetings/${meeting}/business-meeting-2026-12-03`);
  const search = page.getByRole("search").first();
  await expect(
    search.getByRole("checkbox", { name: /December 3, 2026/u }),
  ).toBeChecked();
  await search.getByLabel("Search for").fill("bridge");
  await search.getByRole("button", { name: "Search" }).click();
  await expect(page).toHaveURL(new RegExp(`[?&]meeting=${meeting}`, "u"));

  // The filters carry over to the results page, where they can be unticked.
  const again = page.getByRole("search").first();
  await again.getByRole("checkbox", { name: /December 3, 2026/u }).uncheck();
  await again.getByRole("button", { name: "Search" }).click();
  await expect(page).not.toHaveURL(/[?&]meeting=/u);
  await expect(page).toHaveURL(new RegExp(`[?&]body=${bcc}`, "u"));
});

test("pages outside any place have no filters in the search bar", async ({
  page,
}) => {
  await page.goto("/");
  const search = page.getByRole("search").first();
  await expect(search.getByRole("checkbox")).toHaveCount(0);
  await expect(
    page.getByRole("navigation", { name: "Main" }).getByRole("link"),
  ).toHaveText(["Places", "Search", "Sign in"]);
});
