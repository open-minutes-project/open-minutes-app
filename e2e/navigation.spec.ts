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
    scope.getByRole("checkbox", {
      name: /Board of County Commissioners/u,
    }),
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

test("a meeting's filters share one line with the search button", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(`/meetings/${meeting}/business-meeting-2026-12-03`);
  const search = page.getByRole("search").first();
  const boxes = await Promise.all(
    [
      search.getByRole("checkbox", { name: /Board of County/u }),
      search.getByRole("checkbox", { name: /December 3, 2026/u }),
      search.getByLabel("Search for"),
      search.getByRole("button", { name: "Search" }),
    ].map((part) => part.boundingBox()),
  );
  const middles = boxes.map((box) => box!.y + box!.height / 2);
  expect(Math.max(...middles) - Math.min(...middles)).toBeLessThan(4);
  // A date is never cut.
  const date = search.getByText("December 3, 2026");
  expect(await date.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
});

test("a filter's name stays readable in a narrower window", async ({
  page,
}) => {
  await page.setViewportSize({ width: 800, height: 800 });
  await page.goto(`/meetings/${meeting}/business-meeting-2026-12-03`);
  const name = page
    .getByRole("search")
    .first()
    .getByText("Board of County Commissioners,");
  const box = await name.boundingBox();
  expect(box!.width).toBeGreaterThan(40);
});

test("pages outside any place have no filters in the search bar", async ({
  page,
}) => {
  await page.goto("/");
  const search = page.getByRole("search").first();
  await expect(search.getByRole("checkbox")).toHaveCount(0);
  await expect(
    page.getByRole("navigation", { name: "Main" }).getByRole("link"),
  ).toHaveText(["Find", "Search", "Sign in"]);
});

test("the body directory form submits without JavaScript", async ({ page }) => {
  await page.goto("/find?show=bodies");
  await page.getByLabel("Place or public body").fill("ZZ E2E");
  await page
    .getByRole("checkbox", { name: "Include dissolved bodies" })
    .check();
  await page.getByRole("button", { name: "Find", exact: true }).click();

  const url = new URL(page.url());
  expect(url.pathname).toBe("/find");
  expect(url.searchParams.get("show")).toBe("bodies");
  expect(url.searchParams.get("q")).toBe("ZZ E2E");
  expect(url.searchParams.get("dissolved")).toBe("1");
  await expect(page.getByRole("status")).toContainText(
    "Showing 25 of 28 bodies.",
  );
  const table = page.getByRole("table", { name: "Matching public bodies" });
  await expect(table.getByRole("rowheader")).toHaveCount(25);
  const pager = page.getByRole("navigation", { name: "Body directory pages" });
  await expect(pager).toContainText("Page 1 of 2");
  await expect(pager.getByText("Previous page")).toHaveAttribute(
    "aria-disabled",
    "true",
  );
  await expect(pager.getByRole("link", { name: "Next page" })).toBeVisible();
});

test("body directory pagination keeps filters and Clear filters resets them", async ({
  page,
}) => {
  await page.goto("/find?show=bodies&q=ZZ+E2E&dissolved=1");
  await page.getByRole("link", { name: "Next page" }).click();

  const url = new URL(page.url());
  expect(url.searchParams.get("q")).toBe("ZZ E2E");
  expect(url.searchParams.get("dissolved")).toBe("1");
  expect(url.searchParams.get("page")).toBe("2");
  await expect(page.getByRole("status")).toContainText(
    "Showing 3 of 28 bodies.",
  );
  const table = page.getByRole("table", { name: "Matching public bodies" });
  await expect(table.getByRole("rowheader")).toHaveText([
    "ZZ E2E Directory Board 26",
    "ZZ E2E Former Board 01 Dissolved",
    "ZZ E2E Former Board 02 Dissolved",
  ]);
  const pager = page.getByRole("navigation", { name: "Body directory pages" });
  await expect(pager).toContainText("Page 2 of 2");
  await expect(pager.getByText("Next page")).toHaveAttribute(
    "aria-disabled",
    "true",
  );

  await page.getByRole("link", { name: "Clear filters" }).click();
  await expect(page).toHaveURL(/\/find\?show=bodies$/u);
  await expect(page.getByLabel("Place or public body")).toHaveValue("");
  await expect(
    page.getByRole("checkbox", { name: "Include dissolved bodies" }),
  ).not.toBeChecked();
  await expect(page.getByRole("status")).toContainText(
    "Showing 25 of 56 bodies.",
  );
});

test("a page past the last body result returns to the last valid page with filters", async ({
  page,
}) => {
  await page.goto("/find?show=bodies&q=ZZ+E2E&dissolved=1&page=50");

  await expect(page.getByRole("status")).toContainText(
    "Showing 0 of 28 bodies.",
  );
  await expect(
    page.getByText("Page 50 is past the last page of results."),
  ).toBeVisible();
  await expect(page.getByText("This search has 2 pages.")).toBeVisible();
  await expect(page.getByText(/No bodies match/u)).toHaveCount(0);

  const pager = page.getByRole("navigation", { name: "Body directory pages" });
  await expect(pager).toContainText("Page 50 is past the last page (2).");
  await pager.getByRole("link", { name: "Previous page" }).click();

  const url = new URL(page.url());
  expect(url.searchParams.get("q")).toBe("ZZ E2E");
  expect(url.searchParams.get("dissolved")).toBe("1");
  expect(url.searchParams.get("page")).toBe("2");
  await expect(page.getByRole("status")).toContainText(
    "Showing 3 of 28 bodies.",
  );
  await expect(
    page
      .getByRole("table", { name: "Matching public bodies" })
      .getByRole("rowheader"),
  ).toHaveText([
    "ZZ E2E Directory Board 26",
    "ZZ E2E Former Board 01 Dissolved",
    "ZZ E2E Former Board 02 Dissolved",
  ]);
});
