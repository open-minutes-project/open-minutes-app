import { expect, test } from "@playwright/test";

const meetingPath =
  "/meetings/meeting_01m9nx1hnafqv8dves3c34zq0m/business-meeting-2026-12-03";

// Search is a plain GET form, so every test runs without JavaScript.
test.use({ javaScriptEnabled: false });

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

  const results = page.getByRole("list", { name: /results for/u });
  const item = results.getByRole("listitem").filter({ hasText: "VI.B.2" });
  await expect(item.locator("mark")).toHaveText("Bridge");
  await expect(item).toContainText(
    /Business Meeting,\s+Board of County Commissioners,\s+.+,\s+December 3, 2026/u,
  );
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
  const results = page.getByRole("list", { name: /results for/u });
  await expect(results.getByRole("listitem").first()).toContainText(
    "Attachment",
  );
  await expect(results).not.toContainText("Agenda item");
});

test("a date range outside the meeting finds nothing", async ({ page }) => {
  await page.goto("/search?q=bridge&from=2026-12-04");
  await expect(
    page.getByRole("heading", { name: "0 results for “bridge”" }),
  ).toBeVisible();
  const help = page.getByText("Nothing matched.");
  await expect(help).toContainText("untick a filter");

  // Without a filter there's nothing to untick.
  await page.goto("/search?q=unmatched+words&sort=newest");
  await expect(help).toContainText("Try fewer words.");
  await expect(help).not.toContainText("untick");
});

test("a transcript filter keeps meetings with or without one", async ({
  page,
}) => {
  await page.goto("/search?q=bridge&transcript=yes");
  const results = page.getByRole("list", { name: /results for/u });
  await expect(results.getByRole("listitem").first()).toContainText(
    "Computer transcript",
  );
  const token = page.getByRole("checkbox", {
    name: "only meetings with transcripts",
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
