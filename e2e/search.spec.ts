import { expect, test, type Page } from "@playwright/test";

const meetingPath =
  "/meetings/meeting_01m9nx1hnafqv8dves3c34zq0m/business-meeting-2026-12-03";

// Search is a plain GET form, so every test runs without JavaScript.
test.use({ javaScriptEnabled: false });

const results = (page: Page) =>
  page.getByRole("list", { name: /results? for/u });

test("the form searches and filters, and results link to the meeting", async ({
  page,
}) => {
  await page.goto("/");
  await page
    .getByRole("navigation", { name: "Main" })
    .getByRole("link", { name: "Search" })
    .click();
  await page.getByLabel("Search for").fill("bridge");
  await page.getByRole("button", { name: "Search", exact: true }).click();
  await expect(page).toHaveURL(/[?&]q=bridge/u);

  await page
    .getByLabel("Held by", { exact: true })
    .selectOption("body_01m9nvzyrnf25txmsjrdjbrec4");
  await page.getByLabel("Meetings from").fill("2026-12-01");
  await page.getByRole("button", { name: "Apply filters" }).click();
  await expect(
    page.getByRole("heading", { name: "2 results for “bridge”" }),
  ).toBeVisible();
  // Filters keep their values on the results page.
  await expect(page.getByLabel("Search for")).toHaveValue("bridge");
  await expect(page.getByLabel("Held by", { exact: true })).toHaveValue(
    "body_01m9nvzyrnf25txmsjrdjbrec4",
  );

  // Both matches sit under one heading for their meeting.
  await expect(page.getByText("In 1 meeting")).toBeVisible();
  const meeting = results(page).locator("> li");
  await expect(meeting).toHaveCount(1);
  await expect(
    meeting.getByRole("heading", { level: 2, name: "Business Meeting" }),
  ).toBeVisible();
  await expect(meeting).toContainText(
    /Board of County Commissioners, .+, December 3, 2026/u,
  );
  await expect(meeting.getByText("Computer transcript")).toHaveCount(1);

  const item = meeting.getByRole("listitem").filter({ hasText: "VI.B.2" });
  await expect(item.locator("mark")).toHaveText("Bridge");
  await item.getByRole("link", { name: /Bull Run River Bridge/u }).click();
  await expect(page).toHaveURL(
    new RegExp(`${meetingPath}#agenda_item_01m9nx1hnve7c95f25nztxjdjk$`, "u"),
  );
});

test("a document type filter shows only those documents", async ({ page }) => {
  await page.goto("/search?q=amendment&type=minutes");
  await expect(
    page.getByRole("heading", { name: "0 results for “amendment”" }),
  ).toBeVisible();
  await page.goto("/search?q=amendment&type=attachment");
  await expect(results(page)).toContainText("Attachment");
  await expect(results(page)).not.toContainText("Agenda item");
});

test("a date range outside the meeting finds nothing", async ({ page }) => {
  await page.goto("/search?q=bridge&from=2026-12-04");
  await expect(
    page.getByRole("heading", { name: "0 results for “bridge”" }),
  ).toBeVisible();
  const help = page.getByText("Nothing matched.");
  await expect(help).toContainText("remove a filter");

  // Without a filter there's nothing to remove.
  await page.goto("/search?q=unmatched+words&sort=newest");
  await expect(help).toContainText("Try fewer words.");
  await expect(help).not.toContainText("filter");
});

test("a transcript filter keeps meetings with or without one", async ({
  page,
}) => {
  await page.goto("/search?q=bridge&transcript=yes");
  await expect(results(page).getByRole("listitem").first()).toContainText(
    "Computer transcript",
  );
  await page.getByText("Searching: 1 filter").click();
  const token = page.getByRole("checkbox", {
    name: "Only meetings with transcripts",
  });
  await expect(token).toBeChecked();
  await expect(page.getByRole("combobox", { name: "Transcript" })).toHaveValue(
    "yes",
  );

  await page.goto("/search?q=bridge&transcript=no");
  await expect(
    page.getByRole("heading", { name: "0 results for “bridge”" }),
  ).toBeVisible();
});

test("each active filter has a link that removes it", async ({ page }) => {
  await page.goto(
    "/search?q=amendment&type=attachment&from=2026-12-01&page=2&sort=newest",
  );
  const active = page.getByRole("list", { name: "Active filters" });
  await expect(active.getByRole("link")).toHaveCount(2);
  await active
    .getByRole("link", { name: "Remove filter: only attachments" })
    .click();
  await expect(page).toHaveURL(
    /\/search\?q=amendment&from=2026-12-01&sort=newest$/u,
  );
  await expect(active.getByRole("link")).toHaveCount(1);

  // Both places apply, so both are listed.
  await page.goto(
    "/search?q=bridge&jurisdiction=jurisdiction_01m9nvzyrmf25txmqrqmgdywqe&body=body_01m9nvzyrnf25txmsjrdjbrec4",
  );
  await expect(active.getByRole("link")).toHaveCount(2);
});

test("a meeting with more matches links to all of them", async ({ page }) => {
  await page.goto("/search?q=amendment");
  await page
    .getByRole("link", { name: /See all \d+ matches in this meeting/u })
    .first()
    .click();
  await expect(page).toHaveURL(/[?&]meeting=meeting_/u);
  const matches = results(page).getByRole("listitem").getByRole("listitem");
  expect(await matches.count()).toBeGreaterThan(3);
  await expect(page.getByText("matches in this meeting")).toHaveCount(0);
});

test("the search page without words has no filters to set", async ({
  page,
}) => {
  await page.goto("/search");
  await expect(
    page.getByRole("heading", { name: "Search the records" }),
  ).toBeVisible();
  await expect(page.getByLabel("Held by")).toHaveCount(0);
  await page.getByRole("link", { name: "public hearing" }).click();
  await expect(page).toHaveURL("/search?q=public+hearing");
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("the filters fold above the results", async ({ page }) => {
    await page.goto("/search?q=bridge&from=2026-12-01");
    const control = page.getByText("Filters (1 active)");
    await expect(control).toBeInViewport();
    const body = page.getByLabel("Held by", { exact: true });
    await expect(body).toBeHidden();
    const [filters, first] = await Promise.all([
      control.boundingBox(),
      results(page).boundingBox(),
    ]);
    expect(filters!.y).toBeLessThan(first!.y);
    await control.click();
    await expect(body).toBeVisible();
  });
});

test("a copied hit opens the matching passage in the second transcript", async ({
  page,
  browser,
}) => {
  await page.goto(
    "/search?q=transportation&type=transcript&meeting=meeting_01ma30ev32f53sa6pvbbhawn7c",
  );
  const artifact = "artifact_01ma30ev37eqba81wqvevbavwv";
  const anchor = `t-${artifact}-180000`;
  const hit = results(page).getByRole("link", { name: /Speech recognition/u });
  const href = await hit.getAttribute("href");
  expect(href).toContain(`?transcript=${artifact}#${anchor}`);
  await expect(
    results(page).getByRole("link", { name: "Play recording here" }),
  ).toHaveAttribute(
    "href",
    "https://www.youtube.com/watch?v=e2eVideoTwo&t=180s",
  );
  const fresh = await browser.newPage({ javaScriptEnabled: false });
  await fresh.goto(new URL(href!, page.url()).href);
  await expect(fresh.locator(`#${anchor}`)).toContainText(
    "transportation plan",
  );
  await expect(fresh.locator("#transcript")).toContainText("come to order");
  await fresh.close();
});

test("a zero-hit search still shows which meetings have searchable records", async ({
  page,
}) => {
  const body = "body_01m9nvzyrnf25txmsjrdjbrec4";
  await page.goto(
    `/search?q=unicorns&body=${body}&from=2026-12-03&to=2026-12-03`,
  );
  await expect(
    page.getByRole("heading", { name: /0 results for/u }),
  ).toBeVisible();
  const summary = page.getByText(/the archive lists 1 meeting/u);
  await expect(summary).toContainText("Transcripts 1");
  await expect(
    summary.getByRole("link", { name: "Check for missing records" }),
  ).toHaveAttribute("href", `/bodies/${body}/coverage`);
  await page.goto(`/search?q=unicorns&body=${body}&to=1800-01-01`);
  await expect(page.getByText(/Coverage is unknown/u)).toBeVisible();
});
