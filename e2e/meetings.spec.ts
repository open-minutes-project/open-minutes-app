import { expect, test } from "@playwright/test";

const meetingPath =
  "/meetings/meeting_01m9nx1hnafqv8dves3c34zq0m/business-meeting-2026-12-03";

test("a body page lists its meetings and links to them", async ({ page }) => {
  await page.goto(
    "/bodies/body_01m9nvzyrnf25txmtaj79548ze/housing-authority-board-of-commissioners",
  );
  const latest = page.getByTestId("latest-meeting");
  await expect(latest).toContainText("Thursday, 10:00 AM");
  await expect(
    latest.getByRole("link", {
      name: /^Business Meeting\s*, December 3, 2026$/u,
    }),
  ).toHaveAttribute("href", meetingPath);

  const past = page.getByRole("region", { name: "Past meetings" });
  const row = past.getByRole("listitem").filter({ hasText: "Thu 3" });
  await expect(past).toContainText("Held unless marked.");
  await expect(row).not.toContainText("Held");
  await expect(row).toContainText(
    "Computer transcript, agenda, minutes, video",
  );
  await row.getByRole("link", { name: /December 3, 2026/u }).click();
  await expect(page).toHaveURL(meetingPath);
});

test("a meeting breadcrumb leads through Bodies and its convening body", async ({
  page,
}) => {
  await page.goto(meetingPath);
  const crumbs = page.getByRole("navigation", { name: "Breadcrumb" });
  await expect(crumbs.getByRole("link")).toHaveText([
    "Home",
    "Bodies",
    /^Board of County Commissioners, /u,
  ]);
  await expect(crumbs.locator('[aria-current="page"]')).toHaveText(
    "December 3, 2026",
  );
});

test("a meeting page shows its time, bodies, records and agenda", async ({
  page,
}) => {
  await page.goto(meetingPath);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    /Board of County Commissioners, .+\s+Business Meeting, December 3, 2026/u,
  );
  // Stored in UTC (18:00), shown in the meeting's own time zone.
  // The title has the date, so it isn't repeated.
  await expect(page.getByTestId("meeting-facts")).toHaveText(
    /^\s*Held\s+Thursday, 10:00\sAM PST · /u,
  );

  const joint = page.getByRole("list", { name: "Meeting together:" });
  await expect(joint.getByRole("link")).toHaveText([
    "Board of County Commissioners",
    "Housing Authority Board of Commissioners",
    "WES Board of Directors",
  ]);

  await page.goto(`${meetingPath}#records`);
  const records = page.getByTestId("records");
  await expect(
    records.getByRole("link", { name: /^Draft minutes/u }),
  ).toHaveAttribute("href", /#minutes$/u);
  await expect(records.getByRole("link", { name: /^Video/u })).toHaveAttribute(
    "href",
    "https://youtu.be/WihTFpJ9XLA",
  );
  await expect(records.locator('svg[data-kind="video"]')).toHaveCount(1);

  await page.goto(`${meetingPath}#agenda`);
  const item = page
    .locator("[id^=agenda_item_]")
    .filter({
      hasText: "III.A",
    })
    .last();
  await expect(item).toContainText("Topic: Zone change, File No. Z0155-26");
  const attachment = item.getByRole("link", {
    name: /Z0155-26\.pdf \(PDF, docs\.clackamas\.us\)/u,
  });
  await expect(attachment).toBeVisible();
  await expect(attachment.locator("svg")).toHaveAttribute("data-kind", "pdf");
  await expect(item.locator("ul > li").first()).toHaveCSS(
    "list-style-type",
    "none",
  );
});

test("the transcript comes first, each paragraph playing the recording", async ({
  page,
}) => {
  await page.goto(meetingPath);
  const transcript = page.getByRole("region", { name: "Transcript" });
  await expect(transcript).toBeVisible();
  await expect(page.locator("#agenda")).toBeHidden();
  await expect(transcript).toContainText("Computer transcript");
  await expect(transcript).toContainText("The minutes are the official record");
  await expect(
    transcript.getByRole("link", { name: /^Play the recording from 1:05$/u }),
  ).toHaveAttribute(
    "href",
    "https://www.youtube.com/watch?v=WihTFpJ9XLA&t=65s",
  );
  await expect(transcript).toContainText("The motion carries.");
  // Shown once, not repeated among the other records.
  await expect(page.getByTestId("records")).not.toContainText("transcript");
});

test("speaker labels from the worker show who is talking", async ({ page }) => {
  await page.goto(meetingPath, { waitUntil: "networkidle" });
  const transcript = page.locator("#transcript");
  const turns = transcript.locator(".meeting-transcript__passage");
  await expect(turns.locator(".meeting-transcript__speaker")).toHaveText([
    "Speaker 1",
    "Speaker 2",
    "Speaker 1",
    "Motion and vote",
    "Speaker 1",
  ]);
  await expect(turns.nth(0)).toContainText(/Good morning\..* the roll\?/u);
  // Each turn plays the recording from its own start.
  await expect(
    turns.nth(1).getByRole("link", { name: "Play the recording from 0:08" }),
  ).toHaveAttribute("href", "https://www.youtube.com/watch?v=WihTFpJ9XLA&t=8s");
  // One person talking on is a new paragraph, without the name again.
  await expect(turns.nth(3)).toContainText("Is there a motion?");
  // The labels aren't part of the text, so finding them finds nothing.
  await transcript.getByLabel("Find in the transcript").fill("speaker");
  await expect(page.getByTestId("transcript-matches")).toHaveText(
    "No paragraphs mention “speaker”.",
  );
});

test("a motion and its vote share a block without speakers", async ({
  page,
}) => {
  await page.goto(meetingPath, { waitUntil: "networkidle" });
  const vote = page
    .locator(".meeting-transcript__passage")
    .filter({ hasText: "Motion and vote" });
  await expect(vote).toContainText("speakers aren’t labeled here");
  await expect(vote).not.toContainText(/Speaker \d/u);
  await expect(
    vote.getByRole("link", { name: "Play the recording from 2:12" }),
  ).toHaveAttribute(
    "href",
    "https://www.youtube.com/watch?v=WihTFpJ9XLA&t=132s",
  );
  await expect(vote.getByRole("term")).toHaveText([
    "Commissioner Savas?",
    "Commissioner Helm?",
  ]);
  await expect(vote.getByRole("definition")).toHaveText(["Aye.", "Aye."]);
  await expect(vote).toContainText("The motion carries.");
  // Finding words keeps speakers off the vote too.
  await page.getByLabel("Find in the transcript").fill("carries");
  await expect(vote.locator("mark")).toHaveText("carries");
  await expect(vote).not.toContainText(/Speaker \d/u);
});

test("old transcript links and search hits open the meeting's transcript", async ({
  page,
}) => {
  await page.goto("/meetings/meeting_01m9nx1hnafqv8dves3c34zq0m/transcript");
  await expect(page).toHaveURL(`${meetingPath}#transcript`);
  await page.goto("/search?q=seconded&type=transcript");
  const results = page.getByRole("list", { name: /results? for/u });
  await results
    .getByRole("link", { name: "See all matches in this transcript" })
    .click();
  await expect(page).toHaveURL(
    `${meetingPath}?transcript=artifact_01m9nx1hnvfzzzzzzzzzzzzzzz&find=seconded#transcript`,
  );
  await expect(page.getByTestId("transcript-matches")).toHaveText(
    "1 paragraph mentions “seconded”.",
  );
});

test("finding in the transcript shows only the paragraphs that match", async ({
  page,
}) => {
  await page.goto(meetingPath, { waitUntil: "networkidle" });
  const transcript = page.locator("#transcript");
  await transcript.getByLabel("Find in the transcript").fill("motion carries");
  await expect(page.getByTestId("transcript-matches")).toHaveText(
    "1 paragraph mentions “motion carries”.",
  );
  await expect(transcript).not.toContainText("Would the clerk please call");
  await transcript.getByRole("link", { name: /^Read in context/u }).click();
  await expect(transcript).toContainText("Would the clerk please call");
});

test("finding works without JavaScript", async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  await page.goto(meetingPath);
  await page.getByLabel("Find in the transcript").fill("roll");
  await page.getByRole("button", { name: "Find" }).click();
  await expect(page).toHaveURL(`${meetingPath}?find=roll#transcript`);
  await expect(page.getByTestId("transcript-matches")).toContainText(
    "1 paragraph mentions “roll”.",
  );
  await context.close();
});

test.describe("in a British English browser", () => {
  test.use({ locale: "en-GB" });

  test("dates follow the visitor's locale", async ({ page }) => {
    await page.goto(meetingPath);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(
      /Business Meeting, 3 December 2026/u,
    );
    // A 24-hour clock, still in the meeting's own time zone.
    await expect(page.getByTestId("meeting-facts")).toContainText(
      "Thursday, 10:00 GMT-8",
    );
  });
});

test("an agenda item can be linked by its ID", async ({ page }) => {
  await page.goto(meetingPath);
  const id = await page
    .locator("[id^=agenda_item_]")
    .filter({ hasText: "HACC #1 #12301 IGA Amendment" })
    .last()
    .getAttribute("id");
  await page.goto(`${meetingPath}#${id}`);
  await expect(page.locator(`#${id}`)).toContainText("II.A");
});

test("the site serves no copies of records", async ({ request }) => {
  const copy = await request.get(
    "/documents/artifact_version_01m9nx1hnafqv8dves3c34zq0m",
  );
  expect(copy.status()).toBe(404);
});
