import { expect, test } from "@playwright/test";

// Meetings from e2e/fixtures/reading.sql.
const policy = "/meetings/meeting_01ma30ev2vft7tde4b9kb6kaac";
const work = "/meetings/meeting_01ma30ev32f53sa6pvbbhawn7c";
const special = "/meetings/meeting_01ma30ev33frk9r6w9wfcxqn4x";
const captions = "artifact_01ma30ev37eh0tktdtpq7e79wr";
const machine = "artifact_01ma30ev37fyf8kr8w9gxwwyys";
const workMachine = "artifact_01ma30ev37eqba81wqvevbavwv";

test("the overview says an unextracted agenda's document is available", async ({
  page,
}) => {
  await page.goto(policy);
  const summary = page.getByTestId("record-summary");
  await expect(summary).toContainText(
    "The agenda packet is available, but its agenda items haven't been extracted yet.",
  );
  await expect(
    summary.getByRole("link", { name: /Agenda packet \(PDF, example\.org\)/u }),
  ).toHaveAttribute("href", "https://example.org/e2e/worksheet.pdf");
  await expect(summary).toContainText("2 versions");
  await expect(page.getByTestId("agenda-state")).toContainText(
    "agenda items haven't been extracted",
  );
  await expect(page.locator("body")).not.toContainText(
    "No agenda items have been recorded",
  );
});

test("the overview links extracted agenda items", async ({ page }) => {
  await page.goto(work);
  const summary = page.getByTestId("record-summary");
  await expect(summary).toContainText("3 items");
  await expect(
    summary.getByRole("link", { name: "See the agenda" }),
  ).toHaveAttribute("href", "#agenda");
});

test("a meeting with no records says none were found, not that none exist", async ({
  page,
}) => {
  await page.goto(special);
  const summary = page.getByTestId("record-summary");
  await expect(summary).toContainText(
    "No agenda document has been found in the sources we track yet.",
  );
  await expect(summary).toContainText("Not found in the sources we track yet");
  await expect(summary.getByRole("link")).toHaveCount(0);
});

test("readers pick one transcript version at a time", async ({ page }) => {
  await page.goto(policy, { waitUntil: "networkidle" });
  const transcript = page.locator("#transcript");
  // The first in the existing order is the default.
  await expect(page.getByTestId("transcript-source")).toContainText(
    "Automatic captions",
  );
  await expect(transcript).toContainText("captions say the bridge study");
  await expect(transcript).not.toContainText("That ends the policy session.");

  await page
    .getByLabel(/This meeting has 2 transcripts/u)
    .selectOption(machine);
  await page.getByRole("button", { name: "Show" }).click();
  await expect(page.getByTestId("transcript-source")).toContainText(
    "Computer transcript",
  );
  await expect(transcript).toContainText("That ends the policy session.");
  await expect(transcript).not.toContainText("captions say");
  await expect(page).toHaveURL(new RegExp(`\\?transcript=${machine}`, "u"));

  // Search runs in the selected version and keeps it.
  await transcript.getByLabel("Find in the transcript").fill("zebra");
  await expect(page.getByTestId("transcript-matches")).toHaveText(
    "2 paragraphs mention “zebra” in this version.",
  );
  await page.reload();
  await expect(page.getByTestId("transcript-source")).toContainText(
    "Computer transcript",
  );
});

test("versions and search work without JavaScript", async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  await page.goto(policy);
  await page
    .getByLabel(/This meeting has 2 transcripts/u)
    .selectOption(machine);
  await page.getByRole("button", { name: "Show" }).click();
  await expect(page).toHaveURL(
    new RegExp(`\\?transcript=${machine}#transcript$`, "u"),
  );
  await page.getByLabel("Find in the transcript").fill("bridge");
  await page.getByRole("button", { name: "Find" }).click();
  await expect(page).toHaveURL(
    new RegExp(`\\?transcript=${machine}&find=bridge#transcript$`, "u"),
  );
  await expect(page.getByTestId("transcript-matches")).toHaveText(
    "1 paragraph mentions “bridge” in this version.",
  );
  await page.getByRole("link", { name: "Clear" }).click();
  await expect(page).toHaveURL(
    new RegExp(`\\?transcript=${machine}#transcript$`, "u"),
  );
  await context.close();
});

test("a paragraph link names its version, so it survives reordering", async ({
  page,
}) => {
  await page.goto(`${policy}?transcript=${machine}`);
  const link = page
    .locator("#transcript")
    .getByRole("link", { name: /^Link to 1:10$/u });
  await expect(link).toHaveAttribute(
    "href",
    new RegExp(`\\?transcript=${machine}#t-${machine}-70000$`, "u"),
  );
  // An older link that numbered transcripts by position still lands.
  await page.goto(`${policy}#t-1-70000`, { waitUntil: "networkidle" });
  await expect(page.getByTestId("transcript-source")).toContainText(
    "Computer transcript",
  );
  await expect(page.locator(`#t-${machine}-70000`)).toBeInViewport();
  await page.goto(`${policy}?transcript=${captions}`);
  await expect(page.getByTestId("transcript-source")).toContainText(
    "Automatic captions",
  );
});

test("an agenda item with a verified start links into its transcript", async ({
  page,
}) => {
  await page.goto(work, { waitUntil: "networkidle" });
  const agenda = page.locator("#agenda");
  const start = agenda.getByRole("link", {
    name: /^Read the transcript from 2:10\s?, for Transportation plan update$/u,
  });
  // The first paragraph at or after 2:10 starts at 3:00.
  await expect(start).toHaveAttribute(
    "href",
    new RegExp(`\\?transcript=${workMachine}#t-${workMachine}-180000$`, "u"),
  );
  // Past the end of its transcript, and without a start: no link.
  await expect(
    agenda.getByRole("link", { name: /Read the transcript/u }),
  ).toHaveCount(1);
  await expect(agenda).toContainText("Budget hearing");

  await start.click();
  await expect(page.getByTestId("transcript-source")).toContainText(
    "Computer transcript",
  );
  const target = page.locator(`#t-${workMachine}-180000`);
  await expect(target).toBeInViewport();
  await expect(target).toContainText("transportation plan update");
});

test("an agenda start link works without JavaScript", async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  await page.goto(work);
  // Without JavaScript the agenda starts collapsed.
  await page.locator("#agenda > summary").click();
  await page
    .getByRole("link", { name: /Read the transcript from 2:10/u })
    .click();
  await expect(page.getByTestId("transcript-source")).toContainText(
    "Computer transcript",
  );
  await expect(page.locator(`#t-${workMachine}-180000`)).toBeVisible();
  await context.close();
});
