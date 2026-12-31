import { expect, test, type Page } from "@playwright/test";

import { signInAsAdmin } from "./admin-helpers.ts";
import { signInAsReader } from "./reader-helpers.ts";

const listing = "186236";
const form = `/request-tracking?census=${listing}`;

test.describe("national finder without JavaScript", () => {
  test.use({ javaScriptEnabled: false });
  test("search from home and return after sign-in", async ({ page }) => {
    await page.goto("/");
    const places = page.getByRole("search", { name: "Places" });
    await expect(places.getByLabel("State").locator("option")).toHaveCount(52);
    await places.getByLabel("Place or public body").fill("Kansas City");
    await places.getByLabel("State").selectOption("mo");
    await places.getByRole("button", { name: "Find", exact: true }).click();
    await expect(page.getByLabel("State")).toHaveValue("mo");
    await expect(page.getByLabel("Place or public body")).toHaveValue(
      "Kansas City",
    );
    const result = page.getByRole("listitem").filter({
      has: page.getByRole("heading", {
        name: "City of Kansas City",
        exact: true,
      }),
    });
    await expect(result).toContainText("Not tracked");
    await result.getByRole("link", { name: /Request tracking/u }).click();
    expect(new URL(page.url()).searchParams.get("next")).toBe(form);
  });

  test("pages preserve filters and link to existing records once", async ({
    page,
  }) => {
    await page.goto("/find?state=ca&kind=city");
    await page.getByRole("link", { name: "Next page" }).click();
    await expect(page.getByLabel("State")).toHaveValue("ca");
    await expect(page.getByLabel("Type")).toHaveValue("city");
    await page.getByRole("link", { name: "Clear filters" }).click();
    await expect(page.getByRole("link", { name: "California" })).toBeVisible();
    await page.goto("/find?q=North+Clackamas+School+District");
    await expect(page.getByRole("status")).toContainText("1 place");
    await expect(
      page.getByText("Tracking meetings", { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole("link", {
        name: "North Clackamas School District",
        exact: true,
      }),
    ).toHaveAttribute("href", /jurisdictions\/jurisdiction_.*north-clackamas/u);
    await expect(
      page.getByRole("link", { name: /Request tracking/u }),
    ).toHaveCount(0);
  });
});

test("a state lists its largest places first, with their size", async ({
  page,
}) => {
  await page.goto("/find?state=co&kind=city");
  const places = page.getByRole("main").getByRole("listitem");
  await expect(places.first()).toContainText("City and County of Denver");
  await expect(places.first()).toContainText(/[\d,]+ residents/u);
  await expect(places.nth(1)).toContainText("City of Colorado Springs");
});

test("a place result names its county and state", async ({ page }) => {
  await page.goto("/find?q=North+Clackamas+School+District");
  await expect(
    page.getByText("School district · Clackamas County, Oregon"),
  ).toBeVisible();
});

test("one search finds bodies and places, then lists every matching body", async ({
  page,
}) => {
  await page.goto("/find?q=Clackamas&state=or");
  await expect(page.getByRole("main").getByRole("status")).toContainText(
    /\d+ public bodies and\s+\d+ places\s+matching “Clackamas” in Oregon/u,
  );
  await expect(
    page.getByRole("main").getByRole("heading", { level: 2 }),
  ).toHaveText(["Public bodies", "Places"]);
  await page.getByRole("link", { name: /See all \d+ public bodies/u }).click();
  await expect(page).toHaveURL("/find?show=bodies&q=Clackamas&state=or");
  await expect(
    page.getByRole("table", { name: "Matching public bodies" }),
  ).toBeVisible();
});

test("a body's name finds it even when no place matches", async ({ page }) => {
  await page.goto("/find?q=C4+Metro+Subcommittee");
  await expect(
    page.getByRole("link", { name: "C4 Metro Subcommittee" }),
  ).toBeVisible();
  await expect(page.getByText(/No places match/u)).toBeVisible();
});

test("the lists the finder replaced redirect with their filters", async ({
  request,
}) => {
  const moved = [
    ["/bodies", "/find?show=bodies"],
    [
      "/bodies?q=ZZ+E2E&dissolved=1&page=2",
      "/find?show=bodies&q=ZZ+E2E&dissolved=1&page=2",
    ],
    ["/jurisdictions", "/find"],
    ["/find?show=places", "/find"],
    ["/find?show=places&q=&state=&kind=", "/find"],
    [
      "/jurisdictions?find=housing&kind=city",
      "/find?show=places&q=housing&kind=city",
    ],
  ] as const;
  const responses = await Promise.all(
    moved.map(([from]) => request.get(from, { maxRedirects: 0 })),
  );
  expect(responses.map((r) => r.status())).toEqual(moved.map(() => 301));
  expect(responses.map((r) => r.headers().location)).toEqual(
    moved.map(([, to]) => to),
  );
});

test("Browse lists the places with records first, each linked once", async ({
  page,
}) => {
  await page.goto("/find");
  const main = page.getByRole("main");
  await expect(
    main.getByRole("heading", { level: 1, name: "Browse places" }),
  ).toBeVisible();
  const headings = await main
    .getByRole("heading", { level: 2 })
    .allTextContents();
  expect(headings[0]).toBe("Oregon");
  expect(headings.slice(-2)).toEqual([
    "Look up any local government",
    "Every local government, by state",
  ]);
  const oregon = main.getByRole("region", { name: "Oregon" });
  const names = await oregon.getByRole("link").allTextContents();
  expect(names).toEqual(names.toSorted((a, b) => a.localeCompare(b, "en")));
  await expect(
    main.getByRole("link", { name: "Clackamas County", exact: true }),
  ).toHaveCount(1);
  await expect(main.getByText(/Kansas City/u)).toHaveCount(0);

  await page.goto("/find?show=places&state=or");
  const row = main.getByRole("listitem").filter({ hasText: "Metro" }).first();
  await expect(row.locator('a[href^="/jurisdictions/"]')).toHaveCount(1);
});

test("the public API omits requests and the form requires a session", async ({
  request,
}) => {
  expect((await request.get("/api/tracking?census=186236")).status()).toBe(401);
  expect(
    (
      await request.post("/proposals/tracking", {
        maxRedirects: 0,
        form: { census: listing, body: "City Council" },
      })
    ).status(),
  ).toBe(401);
  const directory = await request.get(
    "/api/directory?state=mo&kind=city&q=Kansas+City",
  );
  expect(await directory.text()).not.toContain("pending");
  expect(await directory.json()).toMatchObject({
    release: "2026",
    rows: [
      { censusId: listing, tracking: 0, path: null },
      { name: "CITY OF NORTH KANSAS CITY" },
    ],
  });
});

test("a reader requests, withdraws, then receives a review decision without enabling imports", async ({
  page,
  browser,
}) => {
  test.setTimeout(60_000);
  const email = `e2e-tracking-${Date.now()}@example.org`;
  await signInAsReader(page, email);
  await page.goto(form);
  await page.getByLabel("Public body").fill("City Council");
  await page.getByRole("button", { name: "Send for review" }).click();
  await expect(page.getByText("Tracking request received")).toBeVisible();
  await expect(
    page.getByRole("rowheader", { name: /Tracking request for City Council/u }),
  ).toHaveCount(1);
  await page.goto(form);
  await expect(page.getByText(/Your request is waiting/u)).toBeVisible();
  await page.getByRole("link", { name: /View or withdraw/u }).click();
  await page.getByRole("button", { name: "Withdraw" }).click();
  await expect(page.getByText("Withdrawn")).toBeVisible();
  await page.goto(form);
  await page.getByLabel("Public body").fill("City Council");
  await page.getByRole("button", { name: "Send for review" }).click();
  await expect(page.getByText("Tracking request received")).toBeVisible();

  const admin = await browser.newPage();
  await signInAsAdmin(admin, "/review");
  const proposal = admin.getByRole("article").filter({ hasText: email });
  await expect(proposal).toContainText("City Council");
  const setup = await proposal
    .getByRole("link", { name: "Review place details" })
    .getAttribute("href");
  await proposal.getByRole("button", { name: "Approve" }).click();
  await expect(admin.getByText("Approved", { exact: true })).toBeVisible();
  await admin.goto(setup!);
  await expect(admin.getByLabel("Name", { exact: true })).toHaveValue(
    "CITY OF KANSAS CITY",
  );
  await expect(admin.getByLabel("State")).toHaveValue("mo");
  await expect(admin.getByLabel("Time zone")).toHaveValue("America/Chicago");
  await rejectsUnconfirmedSource(admin);
  await admin.close();
  await page.reload();
  await expect(page.getByText("Approved", { exact: true })).toBeVisible();
  await page.goto("/find?q=Kansas+City&state=mo&kind=city");
  await expect(
    page.getByText("Not tracked", { exact: true }).first(),
  ).toBeVisible();
});

for (const url of [
  "/",
  "/find",
  "/find?state=ny",
  "/find?q=NonexistentCityName",
]) {
  test(`Fits a narrow phone at ${url}`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 720 });
    await page.goto(url);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
      url,
    ).toBeLessThanOrEqual(320);
  });
}

/**
 * A direct post still needs explicit consent to the first import.
 * @param admin Authenticated admin.
 * @returns Nothing.
 */
async function rejectsUnconfirmedSource(admin: Page): Promise<void> {
  const attempt = await admin.request.post("/api/admin/jurisdictions", {
    data: {
      census: listing,
      state: "mo",
      name: "Kansas City",
      classification: "city",
      divisionId: "",
      timeZone: "America/Chicago",
      url: "",
      source: {
        pluginId: "example",
        config:
          '{"baseUrl":"https://example.org","timeZone":"America/Los_Angeles"}',
      },
      bodies: [
        {
          name: "Council",
          classification: "council",
          scheme: "manual",
          value: "1",
        },
      ],
    },
  });
  expect(attempt.status()).toBe(422);
  expect(await attempt.text()).toContain("Confirm that this source");
}

test("existing Gresham and Multnomah County records have unique directory links", async ({
  request,
}) => {
  const [city, county] = await Promise.all([
    request.get("/api/directory?q=Gresham&state=or&kind=city"),
    request.get("/api/directory?q=Multnomah&state=or&kind=county"),
  ]);
  expect(await city.json()).toMatchObject({
    total: 1,
    rows: [{ censusId: "173685", tracking: 1, name: "City of Gresham" }],
  });
  expect(await county.json()).toMatchObject({
    total: 1,
    rows: [{ censusId: "173621", tracking: 1, name: "Multnomah County" }],
  });
});
