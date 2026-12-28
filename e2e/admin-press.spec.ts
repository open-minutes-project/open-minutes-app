import { expect, test, type Page } from "@playwright/test";

import { e2eAdmin } from "../playwright.config.ts";
import { expectAccessible, signInAsAdmin } from "./admin-helpers.ts";

const meetingPath =
  "/meetings/meeting_01m9nx1hnafqv8dves3c34zq0m/business-meeting-2026-12-03";
const agendaItem = "agenda_item_01m9nx1hntes7t26y3hxhx0bqj";
const bodyPath =
  "/bodies/body_01m9nvzyrnf25txmsjrdjbrec4/board-of-county-commissioners";

/**
 * Fills the add-press form, with one link that isn't a page here.
 * @param page The page, on the form.
 * @param headline The article's headline.
 * @returns Nothing.
 */
async function fillNewPressItem(page: Page, headline: string): Promise<void> {
  await page
    .getByLabel("Article link")
    .fill(`https://news.example.org/${Date.now()}`);
  await page.getByLabel("Headline").fill(headline);
  await page.getByLabel("Outlet").fill("Example Daily");
  await page.getByLabel("Author (optional)").fill("Sam Reporter");
  await page.getByLabel("Published").fill("2026-12-04");
  await page
    .getByLabel("Page link or ID")
    .fill(`https://openminutes.example${meetingPath}#${agendaItem}`);
  await page.getByRole("button", { name: "Add a link" }).click();
  await page
    .getByRole("group", { name: "Link 2" })
    .getByLabel("Page link or ID")
    .fill("https://news.example.org/not-a-page-here");
}

/**
 * Checks that an article shows, apart from records, on the meeting (naming
 * its agenda item) and the body it was linked to.
 * @param page The page.
 * @param headline The article's headline.
 * @returns Nothing.
 */
async function expectCoverageShown(
  page: Page,
  headline: string,
): Promise<void> {
  await page.goto(meetingPath);
  const press = page.getByRole("complementary", { name: "In the news" });
  await expect(press).toContainText("not official records");
  const article = press.getByRole("listitem").filter({ hasText: headline });
  await expect(article.getByRole("link", { name: headline })).toBeVisible();
  await expect(
    article.getByRole("link", { name: /IV\. READING AND ADOPTION/u }),
  ).toHaveAttribute("href", `#${agendaItem}`);
  await expectAccessible(page);

  await page.goto(bodyPath);
  await expect(
    page
      .getByRole("complementary", { name: "In the news" })
      .getByRole("link", { name: headline }),
  ).toBeVisible();
}

test("the admin links an article, which shows apart on linked pages", async ({
  page,
}) => {
  test.setTimeout(90_000);
  await signInAsAdmin(page, "/admin/press");
  await expect(
    page.getByRole("heading", { level: 1, name: "Press coverage" }),
  ).toBeVisible();
  await expectAccessible(page);

  await page.getByRole("link", { name: "Add a press item" }).click();
  await expectAccessible(page);
  const headline = `E2E article ${Date.now()}`;
  await fillNewPressItem(page, headline);
  await page.getByRole("button", { name: "Add press item" }).click();
  await expect(page.getByRole("alert")).toContainText(
    "Link 2: not a meeting, agenda item or body page",
  );

  await page
    .getByRole("group", { name: "Link 2" })
    .getByLabel("Page link or ID")
    .fill(bodyPath);
  await page.getByRole("button", { name: "Add press item" }).click();
  await expect(page).toHaveURL(/\/admin\/press$/u);
  const row = page.getByRole("row", { name: new RegExp(headline, "u") });
  await expect(row).toContainText("Agenda item: IV. READING AND ADOPTION");
  await expect(row).toContainText("Body: Board of County Commissioners");

  await row.getByRole("link", { name: headline }).click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText(headline);
  await expect(page.getByRole("table", { name: "Linked pages" })).toContainText(
    e2eAdmin.email,
  );
  await expectAccessible(page);

  await expectCoverageShown(page, headline);
});

test("admin press APIs refuse visitors", async ({ request }) => {
  expect((await request.get("/api/admin/press")).status()).toBe(401);
  const created = await request.post("/api/admin/press", { data: {} });
  expect(created.status()).toBe(401);
});
