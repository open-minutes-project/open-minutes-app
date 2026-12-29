import { expect, test } from "@playwright/test";

import { player, playLink, stubYoutube } from "./player-helpers.ts";

// "Work Session" from e2e/fixtures/reading.sql, with YouTube recordings.
const work = "/meetings/meeting_01ma30ev32f53sa6pvbbhawn7c";

test("on a wide screen the open player is beside the transcript", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await stubYoutube(page);
  await page.goto(work, { waitUntil: "networkidle" });
  await playLink(page).click();
  await page.evaluate(() => {
    const words = document.querySelector<HTMLElement>(
      ".meeting-transcript__passages",
    )!;
    // Makes the short fixture long enough to scroll.
    words.style.paddingBottom = "200vh";
    words.scrollIntoView();
  });
  await expect(player(page).locator("iframe")).toBeInViewport({ ratio: 1 });
  const frame = await player(page).boundingBox();
  const words = await page
    .locator(".meeting-transcript__passages")
    .boundingBox();
  expect(frame!.x).toBeGreaterThanOrEqual(words!.x + words!.width);
});

test("leaving the transcript pauses the player and keeps its place", async ({
  page,
}) => {
  const asked = await stubYoutube(page);
  await page.goto(work, { waitUntil: "networkidle" });
  await playLink(page).click();
  const heard = page.frameLocator("iframe").locator("#heard");
  await expect(heard).toContainText("listening");
  const views = page.getByRole("navigation", { name: "Views of this meeting" });
  await views.getByRole("link", { name: /^Agenda/u }).click();
  await expect(player(page)).toBeHidden();
  await views.getByRole("link", { name: "Transcript" }).click();
  await expect(player(page)).toBeVisible();
  await expect(heard).toContainText("pauseVideo");
  // The same player, not loaded again and not started by itself.
  await expect(heard).not.toContainText("playVideo");
  expect(asked).toHaveLength(1);
});

test("playing from another view opens the transcript", async ({ page }) => {
  await stubYoutube(page);
  await page.goto(`${work}#agenda`, { waitUntil: "networkidle" });
  await playLink(page).click();
  await expect(player(page).locator("iframe")).toBeFocused();
  await expect(page).toHaveURL(/#transcript$/u);
});
