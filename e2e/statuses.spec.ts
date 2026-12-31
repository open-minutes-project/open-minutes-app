import { expect, test } from "@playwright/test";

const council = "/bodies/body_01m9nvzyrnf25txmv53yycr8b6/city-council";
const board =
  "/bodies/body_01kcfedjcsebarhwb31asygras/zz-e2e-directory-board-26";
const county =
  "/jurisdictions/jurisdiction_01m9nvzyrmf25txmqrqmgdywqe/clackamas-county";
const yellow = "rgb(255, 213, 46)";

test("a body's meetings come a month at a time, marking the exceptions", async ({
  page,
}) => {
  await page.goto(`${council}?year=2026`);
  const past = page.getByRole("region", { name: "Past meetings" });
  const rows = page.getByTestId("past-meetings").getByRole("listitem");
  await expect(past).toContainText("Held unless marked.");
  await expect(past.getByRole("heading", { level: 3 })).toHaveText(
    "December 2026",
  );
  await expect(rows).toHaveCount(1);
  await expect(rows.locator(".tag")).toHaveCount(0);

  await page.goto(`${council}?year=2026&month=11`);
  await expect(rows).toContainText("Work Session");
  await expect(rows).toContainText("Not confirmed as held");
  // The latest meeting stays the same, whatever month is shown.
  await expect(page.getByTestId("latest-meeting")).toContainText("Dec1");

  await page.goto(`${council}?year=2026&month=10`);
  await expect(rows).toContainText("Cancelled");
});

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false });

  test("months, years and Follow are links", async ({ page }) => {
    await page.goto(council);
    const rows = page.getByTestId("past-meetings").getByRole("listitem");
    await page.getByRole("link", { name: "Nov 1 meeting" }).click();
    await expect(page).toHaveURL(/year=2026&month=11#past-meetings$/u);
    await expect(rows).toContainText("Work Session");
    await page.getByRole("link", { name: /^2025 /u }).click();
    await expect(page).toHaveURL(/year=2025#past-meetings$/u);
    await expect(rows).toContainText("Goal Setting");

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(council);
    const follow = page.getByRole("link", { name: "Follow", exact: true });
    await expect(follow).toBeInViewport();
    await follow.click();
    await expect(
      page.getByRole("heading", { name: "Follow City Council" }),
    ).toBeInViewport();
  });
});

test("the next meeting is one going ahead, with cancelled ones under it", async ({
  page,
}) => {
  await page.goto(board);
  await expect(page.getByTestId("next-meeting")).toContainText("Budget Vote");
  const off = page
    .getByRole("listitem")
    .filter({ hasText: "March 3, 2036" })
    .first();
  await expect(off).toContainText("Cancelled");

  const later = page.getByText("1 later meeting");
  await later.click();
  const closed = page
    .getByRole("listitem")
    .filter({ hasText: "Private Session" });
  await expect(closed).toContainText("Closed to the public");
  await expect(closed).toContainText("Monday, 10:00 AM PDT");

  // Two meetings on one day show its date once.
  const past = page.getByTestId("past-meetings");
  await expect(past.getByRole("listitem")).toHaveCount(2);
  await expect(past.getByText("Wed 4", { exact: true })).toHaveCount(1);
});

test("a place lists its bodies' meetings, and dissolved bodies apart", async ({
  page,
}) => {
  await page.goto(county);
  const main = page.getByRole("main");
  await expect(
    main.getByRole("link", { name: /Budget Vote, March 10, 2036$/u }),
  ).toBeVisible();
  // Cancelled ones are left out.
  await expect(main).not.toContainText("March 3, 2036");
  const former = main.getByRole("link", { name: "ZZ E2E Former Board 01" });
  await expect(former).toBeHidden();
  // Other tests dissolve bodies here too.
  await main.getByText(/^No longer meeting \(\d+\)$/u).click();
  await expect(former).toBeVisible();
  await expect(main).toContainText("dissolved June 30, 2020");
});

test("an old slug keeps the month it asks for", async ({ page }) => {
  const old = council.replace("city-council", "old-name");
  await page.goto(`${old}?year=2026&month=11`);
  await expect(page).toHaveURL(`${council}?year=2026&month=11`);
  await expect(page.getByTestId("past-meetings")).toContainText("Work Session");
});

test("a meeting without a known start time says so", async ({ page }) => {
  await page.goto("/meetings/meeting_01mayvkdtffqxbr6twtqj0dx43");
  await expect(page.getByTestId("meeting-facts")).toContainText(
    "Tuesday, start time not published",
  );
  await expect(page.getByRole("main")).not.toContainText("12:00 AM");
});

test("choosing a year goes to its meetings", async ({ page }) => {
  await page.goto(council, { waitUntil: "networkidle" });
  await page.getByRole("link", { name: /^2025/u }).click();
  await expect(page).toHaveURL(/year=2025#past-meetings$/u);
  await expect(
    page.getByRole("heading", { level: 3, name: "October 2025" }),
  ).toBeInViewport();
});

for (const colorScheme of ["light", "dark"] as const) {
  test(`a table reached by keyboard shows the yellow ring in ${colorScheme}`, async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme });
    await page.goto("/design-system");
    const table = page.getByRole("region", { name: "Recent meetings" }).first();
    await expect(async () => {
      await page.keyboard.press("Tab");
      await expect(table).toBeFocused({ timeout: 50 });
    }).toPass();
    await expect(table).toHaveCSS("box-shadow", `${yellow} 0px 0px 0px 5px`);
  });
}
