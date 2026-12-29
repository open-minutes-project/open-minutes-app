import { expect, test, type Page } from "@playwright/test";

// Meetings from e2e/fixtures/reading.sql: "Budget Hearing" has a transcript
// and an agenda, and "Work Session" has records too.
const hearing = "/meetings/meeting_01ma30ev39q5v459a725akjt1t";
const work = "/meetings/meeting_01ma30ev32f53sa6pvbbhawn7c";

const links = (page: Page) =>
  page.getByRole("navigation", { name: "Views of this meeting" });
const view = (page: Page, name: string) => page.locator(`#${name}`);

test("one view shows at a time, with an address and a way back", async ({
  page,
}) => {
  await page.goto(work, { waitUntil: "networkidle" });
  await expect(links(page).getByRole("link")).toHaveText([
    "Transcript",
    "Agenda 3",
    "Records 3",
  ]);
  await expect(view(page, "transcript")).toBeVisible();
  await expect(view(page, "agenda")).toBeHidden();

  // From the top of the page the heading stays put.
  await links(page)
    .getByRole("link", { name: /^Agenda/u })
    .click();
  await expect(view(page, "agenda")).toBeVisible();
  await expect(view(page, "transcript")).toBeHidden();
  await expect(page).toHaveURL(/#agenda$/u);
  await expect(page.getByRole("heading", { level: 1 })).toBeInViewport();
  await expect(links(page).locator("[aria-current]")).toHaveText("Agenda 3");

  await links(page)
    .getByRole("link", { name: /^Records/u })
    .click();
  await expect(view(page, "records")).toBeVisible();
  await page.goBack();
  await expect(view(page, "agenda")).toBeVisible();
  await page.goBack();
  await expect(view(page, "transcript")).toBeVisible();
  await page.goForward();
  await expect(view(page, "agenda")).toBeVisible();
});

test("views and links into them work without JavaScript", async ({
  browser,
}) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  await page.goto(hearing);
  await expect(view(page, "transcript")).toBeVisible();
  await expect(view(page, "agenda")).toBeHidden();
  const agenda = links(page).getByRole("link", { name: /^Agenda/u });
  const mark = () =>
    agenda.evaluate((el) => getComputedStyle(el).borderBottomColor);
  const plain = await mark();
  await agenda.click();
  await expect(view(page, "agenda")).toBeVisible();
  await expect(view(page, "transcript")).toBeHidden();
  expect(await mark()).not.toBe(plain);

  const item = "agenda_item_01ma30ev392szb2zz3tdrevsfk";
  await page.goto(`${hearing}#${item}`);
  await expect(view(page, item)).toBeInViewport();
  await page.goto(`${hearing}#t-artifact_01ma30ev3a7d2kq9w4x8tnbe5r-2800000`);
  await expect(
    view(page, "t-artifact_01ma30ev3a7d2kq9w4x8tnbe5r-2800000"),
  ).toBeInViewport();
  await context.close();
});

test("nothing scrolls inside the page, and every view prints", async ({
  page,
}) => {
  await page.goto(`${hearing}#agenda`, { waitUntil: "networkidle" });
  const scrolling = await page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>("main *")]
      .filter((el) => /auto|scroll/u.test(getComputedStyle(el).overflowY))
      .map((el) => el.className),
  );
  expect(scrolling).toEqual([]);
  await page.emulateMedia({ media: "print" });
  await expect(view(page, "transcript")).toBeVisible();
  await expect(view(page, "agenda")).toBeVisible();
  await expect(links(page)).toBeHidden();
});
