import { expect, test } from "@playwright/test";

const c4 = "body_01m9nvzyrnf25txmswqc4cgag2";
const c4Path = `/bodies/${c4}/clackamas-county-coordinating-committee-c4`;
const happyValley = "jurisdiction_01m9nvzyrnf25txmrzxhw4x8wk";
const happyValleyPath = `/jurisdictions/${happyValley}/city-of-happy-valley`;

test("a visitor browses from the home page to a body", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: "Browse public bodies" }).click();
  await expect(page).toHaveURL(/\/find\?show=bodies$/u);
  await expect(
    page.getByRole("heading", { level: 1, name: "Public bodies" }),
  ).toBeVisible();

  const table = page.getByRole("table", { name: "All public bodies" });
  await expect(table.getByRole("rowheader")).toHaveCount(25);
  await expect(page.getByRole("main").getByRole("status")).toContainText(
    "Showing 25 of 56 bodies.",
  );
  const pager = page.getByRole("navigation", { name: "Body directory pages" });
  await expect(pager).toContainText("Page 1 of 3");
  await expect(pager.getByText("Previous page")).toHaveAttribute(
    "aria-disabled",
    "true",
  );
  await expect(pager.getByRole("link", { name: "Next page" })).toBeVisible();

  await table
    .getByRole("rowheader")
    .getByRole("link", { name: "Clackamas County Coordinating Committee (C4)" })
    .click();

  await expect(page).toHaveURL(c4Path);
  const crumbs = page.getByRole("navigation", { name: "Breadcrumb" });
  await expect(crumbs.getByRole("link")).toHaveText(["Home", "Bodies"]);
  await expect(crumbs.locator('[aria-current="page"]')).toHaveText(
    "Clackamas County Coordinating Committee (C4)",
  );
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    /Clackamas County\s+Clackamas County Coordinating Committee \(C4\)/u,
  );
  await expect(
    page
      .getByRole("main")
      .getByRole("link", { name: "Clackamas County", exact: true }),
  ).toHaveAttribute(
    "href",
    "/jurisdictions/jurisdiction_01m9nvzyrmf25txmqrqmgdywqe/clackamas-county",
  );
  await expect(
    page.getByRole("heading", { level: 2, name: "Subcommittees" }),
  ).toBeVisible();
  await expect(
    page.getByText("It chose to follow the law in its own rules"),
  ).toBeVisible();
});

test("the directory distinguishes similarly named bodies by type and place", async ({
  page,
}) => {
  await page.goto("/find?show=bodies&q=Happy+Valley");
  await expect(
    page.getByRole("heading", { level: 1, name: "Public bodies" }),
  ).toBeVisible();
  const table = page.getByRole("table", { name: "Matching public bodies" });
  await expect(table.getByRole("rowheader").getByRole("link")).toHaveText([
    "City Council",
    "Planning Commission",
    "Happy Valley Urban Renewal Agency",
  ]);
  const renewal = table.getByRole("row", {
    name: /Happy Valley Urban Renewal Agency/u,
  });
  await expect(renewal.getByRole("rowheader")).toContainText(
    "Urban Renewal Agency Board",
  );

  const city = table.getByRole("row", { name: /City Council/u });
  await expect(
    city.getByRole("cell", { name: "Council", exact: true }),
  ).toBeVisible();
  await expect(
    city.getByRole("link", { name: "City of Happy Valley" }),
  ).toHaveAttribute("href", happyValleyPath);

  const planning = table.getByRole("row", { name: /Planning Commission/u });
  await expect(
    planning.getByRole("cell", { name: "Commission", exact: true }),
  ).toBeVisible();
  await expect(
    planning.getByRole("link", { name: "City of Happy Valley" }),
  ).toHaveAttribute("href", happyValleyPath);
  await planning.getByRole("link", { name: "Planning Commission" }).click();

  await expect(page).toHaveURL(
    /\/bodies\/body_01m9nvzyrnf25txmvetq8zmkp0\/planning-commission$/u,
  );
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    /City of Happy Valley\s+Planning Commission/u,
  );
  await expect(
    page
      .getByRole("main")
      .getByRole("link", { name: "City of Happy Valley", exact: true }),
  ).toHaveAttribute("href", happyValleyPath);
});

test("the public body API returns one bounded page with canonical links", async ({
  request,
}) => {
  const response = await request.get("/api/bodies?q=Happy+Valley");
  expect(response.ok()).toBe(true);
  const body = (await response.json()) as {
    total: number;
    page: number;
    pageSize: number;
    rows: {
      name: string;
      path: string;
      isSoleBody: boolean;
      jurisdiction: { name: string; path: string };
    }[];
  };
  expect(body).toMatchObject({ total: 3, page: 1, pageSize: 25 });
  expect(body.rows.map((row) => row.name)).toEqual([
    "City Council",
    "Planning Commission",
    "Urban Renewal Agency Board",
  ]);
  expect(body.rows.map((row) => row.isSoleBody)).toEqual([false, false, true]);
  expect(body.rows[0]).toMatchObject({
    path: "/bodies/body_01m9nvzyrnf25txmv53yycr8b6/city-council",
    jurisdiction: {
      name: "City of Happy Valley",
      path: happyValleyPath,
    },
  });
});

test("the directory links a subcommittee to its parent body", async ({
  page,
}) => {
  await page.goto("/find?show=bodies&q=C4");
  const table = page.getByRole("table", { name: "Matching public bodies" });
  const metro = table.getByRole("row", { name: /C4 Metro Subcommittee/u });
  await expect(
    metro.getByRole("link", {
      name: "Clackamas County Coordinating Committee (C4)",
    }),
  ).toHaveAttribute("href", c4Path);
});

test("the directory links to places as a secondary way in", async ({
  page,
}) => {
  await page.goto("/find?show=bodies");
  await page
    .getByRole("link", { name: "Browse places with public bodies" })
    .click();
  await expect(page).toHaveURL(/\/find\?show=places$/u);
  await expect(
    page.getByRole("heading", { level: 1, name: "Places with public bodies" }),
  ).toBeVisible();
});

test("an empty directory explains what to try and offers places", async ({
  page,
}) => {
  await page.goto("/find?show=bodies&q=nothing+matches+this");
  await expect(page.getByRole("main").getByRole("status")).toContainText(
    "Showing 0 of 0 bodies.",
  );
  await expect(
    page.getByText(/No bodies match\. Try fewer or different words/u),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Browse places with public bodies" }),
  ).toBeVisible();
});

test("an acting body links the body whose members meet as it", async ({
  page,
}) => {
  await page.goto(
    "/bodies/body_01m9nvzyrnf25txmvpk6b1n0gw/urban-renewal-agency-board",
  );
  const basis = page.getByRole("list").filter({ hasText: "ORS 457.045(3)" });
  await basis.getByRole("link", { name: "City Council" }).click();
  await expect(
    page.getByRole("heading", { level: 1, name: /City Council/u }),
  ).toBeVisible();
});

for (const [label, path] of [
  ["missing", `/bodies/${c4}`],
  ["stale", `/bodies/${c4}/old-name`],
]) {
  test(`a ${label} slug redirects to the canonical URL`, async ({ page }) => {
    const response = await page.goto(path);
    expect(response?.status()).toBe(200);
    await expect(page).toHaveURL(c4Path);
  });
}

test("an unknown ID is a 404", async ({ page }) => {
  const response = await page.goto(
    "/bodies/body_00000000000000000000000000/nobody",
  );
  expect(response?.status()).toBe(404);
});

test("a body page says when its records were last verified", async ({
  page,
}) => {
  await page.goto(c4Path);
  await expect(
    page.getByText("Last checked against the official website"),
  ).toBeVisible();
});

test("the list of places can be narrowed by name", async ({ page }) => {
  await page.goto("/find?show=places", { waitUntil: "networkidle" });
  await page.getByLabel("Place or public body").fill("housing");
  await page.getByRole("button", { name: "Find", exact: true }).click();
  await expect(page).toHaveURL(/show=places&q=housing/u);
  await expect(
    page.getByRole("main").getByRole("heading", { level: 3 }),
  ).toHaveText(["Housing Authority of Clackamas County"]);
  await expect(page.getByRole("main").getByRole("status")).toContainText(
    "1 place",
  );
});
