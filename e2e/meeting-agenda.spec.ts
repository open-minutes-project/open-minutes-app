import { expect, test } from "@playwright/test";

// "Budget Hearing" from e2e/fixtures/reading.sql: sections, and documents and
// topics that repeat its titles, all on one site.
const hearing = "/meetings/meeting_01ma30ev39q5v459a725akjt1t";

test("titles line up beside their numbers, in sections too", async ({
  page,
}) => {
  await page.goto(`${hearing}#agenda`, { waitUntil: "networkidle" });
  const names = page.locator("#agenda .agenda-list .agenda-list__name");
  // The entries inside "II": numbers of different lengths, one long title.
  const nested = page.locator(
    "#agenda .agenda-list .agenda-list .agenda-list__name",
  );
  await expect(nested).toHaveCount(3);
  await expect(names).toHaveCount(6);
  const lefts = await nested.evaluateAll((all) =>
    all.map((el) => Math.round(el.getBoundingClientRect().left)),
  );
  expect(new Set(lefts).size).toBe(1);
  const rights = await page
    .locator("#agenda .agenda-list .agenda-list .agenda-list__number")
    .evaluateAll((all) =>
      all.map((el) => Math.round(el.getBoundingClientRect().right)),
    );
  expect(Math.max(...rights)).toBeLessThanOrEqual(lefts[0]!);
});

test("text that repeats an item's title is left out", async ({ page }) => {
  await page.goto(`${hearing}#agenda`, { waitUntil: "networkidle" });
  const agenda = page.locator("#agenda");
  const contract = "agenda_item_01ma30ev392szb2zz3tdrevsfk";
  const item = page.locator(`#${contract}`);
  const links = item.getByRole("link").filter({ hasNotText: "Wrong link?" });
  await expect(links).toHaveCount(2);
  await expect(links.first()).toHaveAccessibleName(
    /^Attachment for Approval of a contract.+ \(PDF, docs\.example\.org\)$/u,
  );
  await expect(links.last()).toHaveAccessibleName(
    "Exhibit A (PDF, docs.example.org)",
  );
  await expect(item).toContainText("Total value is $278,046 for 5 years.");
  // The description and topic only say the title again.
  const title = "Approval of a resolution adopting the budget";
  await expect(agenda.getByText(title, { exact: true })).toHaveCount(1);
  await expect(agenda.getByText(`${title}.`, { exact: true })).toHaveCount(0);
  await expect(agenda).not.toContainText("Topic: Approval");
  await expect(agenda).toContainText("Topic: Social games license");
});

test("the site that all documents share is named once", async ({ page }) => {
  await page.goto(`${hearing}#agenda`, { waitUntil: "networkidle" });
  const agenda = page.locator("#agenda");
  await expect(
    agenda.getByText("Documents are on docs.example.org."),
  ).toBeVisible();
  const exhibit = agenda.getByRole("link", {
    name: "Exhibit A (PDF, docs.example.org)",
    exact: true,
  });
  await expect(exhibit).toBeVisible();
  await expect(exhibit.getByText("docs.example.org")).toHaveClass(
    "visually-hidden",
  );
});

test("a long description opens without JavaScript", async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  await page.goto(`${hearing}#agenda`);
  const text = page.getByText(/^\(These items are routine/u);
  const folded = await text.evaluate((el) => el.clientHeight);
  await page.locator(".agenda-list__fold > summary").click();
  await expect
    .poll(() => text.evaluate((el) => el.getBoundingClientRect().height))
    .toBeGreaterThan(folded);
  await context.close();
});

const transcript = "artifact_01ma30ev3a7d2kq9w4x8tnbe5r";

test("a roll call shares a block without speakers", async ({ page }) => {
  await page.goto(hearing);
  const roll = page
    .locator(".meeting-transcript__passage")
    .filter({ hasText: "Roll call" });
  await expect(roll).toContainText("mixes up voices in quick replies");
  await expect(roll).not.toContainText(/Speaker \d/u);
  await expect(roll.getByRole("term")).toHaveText(["Rivera?", "Zimmerman?"]);
  await expect(roll.getByRole("definition")).toHaveText(["Here.", "Absent."]);
  await expect(roll).toContainText("Here, good morning.");
});

test("quick answers take one line each", async ({ page }) => {
  await page.goto(hearing);
  const replies = page.locator(".meeting-transcript__passage--short");
  await expect(replies).toHaveCount(3);
  await expect(replies.nth(1)).toHaveText(/Speaker 3\s*Link to 16:52\s*No\./u);
  // The name, time and words share a line, and each can still be linked.
  const tops = await replies
    .nth(1)
    .locator("p, a")
    .evaluateAll((all) =>
      all.map((el) => {
        const box = el.getBoundingClientRect();
        return Math.round((box.top + box.bottom) / 2);
      }),
    );
  expect(Math.max(...tops) - Math.min(...tops)).toBeLessThan(8);
  await page.goto(`${hearing}#t-${transcript}-0`);
  await expect(page.locator(`#t-${transcript}-0`)).toBeInViewport();
});

test("agenda items with known times are named under Jump to", async ({
  page,
}) => {
  await page.goto(hearing);
  const jumps = page.getByRole("navigation", {
    name: "Jump to an agenda item or time",
  });
  // 30:00 is left out, since an item starts before the next mark.
  await expect(jumps.getByRole("link")).toHaveText([
    "15:00",
    "33:10 Consent agenda",
    "45:00",
  ]);
  await jumps.getByRole("link", { name: "33:10 Consent agenda" }).click();
  await expect(page.locator(`#t-${transcript}-2000000`)).toBeInViewport();
});
