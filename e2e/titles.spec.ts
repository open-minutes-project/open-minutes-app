import { expect, test } from "@playwright/test";

const council = "body_01m9nvzyrnf25txmv53yycr8b6";
const dated =
  "/meetings/meeting_01mayvkdtffqxbr6twtqj0dx3d/city-council-dec-01-2026-2026-12-01";
const cancelled = "/meetings/meeting_01mayvkdtme07rsbb5dyt3gxhg";

test("a title that repeats the body and date is shown once, with the place", async ({
  page,
}) => {
  await page.goto(dated);
  // The address keeps the stored title.
  await expect(page).toHaveURL(dated);
  await expect(page).toHaveTitle(
    "City Council, December 1, 2026: City of Happy Valley | Open Minutes Project",
  );
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    /^\s*City of Happy Valley\s+City Council, December 1, 2026\s*$/u,
  );
});

test("a cancellation notice is quoted, not used as the title", async ({
  page,
}) => {
  await page.goto(cancelled);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    /^\s*City of Happy Valley\s+City Council, December 22, 2036\s*$/u,
  );
  await expect(
    page.getByText(
      "“There will be no City Council meetings December 22-28, 2036”",
    ),
  ).toBeVisible();
});

test("a body's lists and feeds use the short titles", async ({
  page,
  request,
}) => {
  await page.goto(`/bodies/${council}`);
  await expect(page).toHaveTitle(
    "City Council, City of Happy Valley | Open Minutes Project",
  );
  const next = page.getByTestId("next-meeting");
  await expect(
    next.getByRole("link", { name: /^City Council\s*, December 22, 2036$/u }),
  ).toBeVisible();
  await expect(next).toContainText("Cancelled");
  await expect(next).toContainText("No later meeting is listed.");
  await expect(next).not.toContainText("There will be no");

  const calendar = await request.get(`/bodies/${council}/calendar.ics`);
  expect(await calendar.text()).toContain(
    "SUMMARY:Cancelled: City Council\\, City of Happy Valley",
  );
});

test("same-title meetings are told apart by location or time", async ({
  page,
}) => {
  for (const [id, label, date] of [
    ["meeting_01mazj9dpbfqztrmz4hnq1853g", "9:30 AM", "June 10, 2025"],
    ["meeting_01mazj9dpbfqztrmz4hnq1853h", "6:00 PM", "June 10, 2025"],
    ["meeting_01mazj9dpbfqztrmz4hnq1853j", "Community Center", "June 12, 2025"],
  ]) {
    // oxlint-disable-next-line no-await-in-loop -- one page visits each
    await page.goto(`/meetings/${id}`);
    const name = `City Council · ${label}, ${date}`;
    // oxlint-disable-next-line no-await-in-loop -- see above
    await expect(page).toHaveTitle(
      `${name}: City of Happy Valley | Open Minutes Project`,
    );
    // oxlint-disable-next-line no-await-in-loop -- see above
    await expect(page.getByRole("heading", { level: 1 })).toContainText(name);
  }
  await page.goto(`/search?q=council&body=${council}&to=2025-12-31`);
  await expect(
    page.getByRole("link", { name: "City Council · Community Center" }),
  ).toBeVisible();
});

test("a place page names its state", async ({ page }) => {
  await page.goto("/jurisdictions/jurisdiction_01m9nvzyrnf25txmsddt6hycpa");
  await expect(page).toHaveTitle(
    "North Clackamas School District, Oregon | Open Minutes Project",
  );
  await expect(page.locator('meta[name="description"]')).toHaveAttribute(
    "content",
    /Oregon/u,
  );
});

test("search names each body's place", async ({ page }) => {
  await page.goto(`/search?q=council&body=${council}`);
  await page.getByText("Searching: 1 filter").click();
  await expect(
    page.getByRole("checkbox", {
      name: /City Council\s*, City of Happy Valley/u,
    }),
  ).toBeChecked();
  await expect(
    page.getByLabel("Held by", { exact: true }).locator("option:checked"),
  ).toHaveText(/City of Happy Valley: City Council/u);
  const results = page.getByRole("list", { name: /results for/u });
  const result = results
    .getByRole("listitem")
    .filter({ hasText: "December 1, 2026" });
  await expect(result).toContainText(
    /City Council\s*City of Happy Valley,\s+December 1, 2026/u,
  );
});
