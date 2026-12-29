import { expect, test } from "@playwright/test";

import { player, playLink, stubYoutube } from "./player-helpers.ts";

// From e2e/fixtures/statuses.sql: a cancelled meeting with no records, between
// one in October 2025 and one in November 2026.
const cancelled = "/meetings/meeting_01mayvkdtffqxbr6twtqj0dx42";
// "Planning Session" from e2e/fixtures/reading.sql.
const waiting = "/meetings/meeting_01ma30ev4c5t9x2wq7m8zkd3ha";

test("a cancelled meeting says so and links the ones around it", async ({
  page,
}) => {
  await page.goto(cancelled);
  const notice = page.getByTestId("meeting-cancelled");
  await expect(notice).toContainText("This meeting was cancelled");
  await expect(
    notice.getByRole("link", { name: "Goal Setting, October 7, 2025" }),
  ).toBeVisible();
  await expect(page.getByTestId("no-transcript")).toHaveCount(0);
  await expect(
    page.getByRole("navigation", { name: "Views of this meeting" }),
  ).toHaveCount(0);
  for (const name of ["Transcript", "Agenda", "Records"]) {
    // Nothing to show, so no empty section.
    // oxlint-disable-next-line no-await-in-loop
    await expect(page.getByRole("heading", { name })).toHaveCount(0);
  }
  await notice.getByRole("link", { name: /^Work Session/u }).click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText(
    "Work Session, November 3, 2026",
  );
});

test("a cancelled meeting's preview promises no records", async ({ page }) => {
  await page.goto(cancelled);
  await expect(page.locator('meta[property="og:description"]')).toHaveAttribute(
    "content",
    /^Cancelled\. City Council, City of Happy Valley, Budget Hearing, /u,
  );
});

test("without a transcript, the agenda opens and says why", async ({
  page,
}) => {
  await page.goto(waiting);
  await expect(page.getByTestId("no-transcript")).toContainText("transcript");
  const views = page.getByRole("navigation", { name: "Views of this meeting" });
  await expect(views.getByRole("link")).toHaveText(["Agenda 1", "Records 2"]);
  await expect(page.getByText("Sidewalk plan")).toBeVisible();
  await expect(page.getByText("Agenda not found")).toHaveCount(0);
  // An old link to the transcript still opens the page's first view.
  await page.goto(`${waiting}#transcript`);
  await expect(page.getByText("Sidewalk plan")).toBeVisible();
});

test("its recording still plays, and in every view", async ({ page }) => {
  await stubYoutube(page);
  await page.goto(waiting);
  await playLink(page).click();
  await expect(player(page)).toBeVisible();
  await page.getByRole("link", { name: "Records 2" }).click();
  await expect(player(page)).toBeVisible();
  await player(page).getByRole("button", { name: "Close" }).click();
  await expect(playLink(page)).toBeFocused();
});
