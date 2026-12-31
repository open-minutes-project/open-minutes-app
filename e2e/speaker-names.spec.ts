/**
 * Naming a transcript's speakers (ADR 0021), end to end: names software works
 * out show by themselves, a contributor suggests others, and an admin approves
 * them and confirms the likely one. Runs in order, since each step needs the
 * last.
 */
import { expect, test } from "@playwright/test";

import { expectAccessible, signInAsAdmin } from "./admin-helpers.ts";
import { signInByLink } from "./reader-helpers.ts";

const speakersPath =
  "/meetings/meeting_01m9nx1hnafqv8dves3cspeak0/speaker-names-meeting-2019-03-07";
// A new address each run, so per-address sign-in limits never carry over.
const email = `e2e-speakers-${Date.now()}@example.org`;
// The agenda says who ran the meeting, so nobody needs to check it.
const chair = /^Craig Roberts\s+Chair\s+\(matches the meeting’s records\)$/u;

test.describe.configure({ mode: "serial" });

test("visitors are asked to sign in before they name speakers", async ({
  page,
  request,
}) => {
  await page.goto(speakersPath);
  await expect(page.getByTestId("speaker-names")).toContainText(
    "Software worked out who is speaking",
  );
  await page.getByRole("link", { name: "Suggest speakers’ names" }).click();
  await expect(page).toHaveURL(/\/sign-in\?next=/u);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Sign in to suggest speakers’ names",
  );
  const response = await request.post("/proposals/speakers", {
    form: { transcript: "x" },
    maxRedirects: 0,
  });
  expect(response.status()).toBe(401);
});

test("public excerpts distinguish matched, likely and unknown voices", async ({
  request,
}) => {
  const path = "/meetings/meeting_01m9nx1hnafqv8dves3cspeak0";
  const response = await request.get(`/v1${path}/transcript?start=0&end=30000`);
  const { passages } = await response.json();
  const { turns } = passages[0];
  expect(turns[0].attribution).toMatchObject({
    speaker: 1,
    name: "Craig Roberts",
    status: "matched",
  });
  expect(turns[1].attribution).toMatchObject({
    speaker: 2,
    name: "Paul Savas",
    status: "likely",
  });
  expect(turns[3]).toMatchObject({ speaker: 3, attribution: null });
  const markdown = await (await request.get(path + "/record.md")).text();
  expect(markdown).toContain("Speaker 1 (Craig Roberts, matched)");
  expect(markdown).toContain("Speaker 2 (Paul Savas, likely)");
  expect(markdown).toContain("Speaker 3: My name");
});

test("an admin makes a reader a contributor", async ({ page, browser }) => {
  await signInByLink(page, email);
  await page
    .getByLabel("Why would you like to contribute?")
    .fill("I know everyone on the board.");
  await page.getByRole("button", { name: "Ask to contribute" }).click();
  await expect(page.getByText("Request sent")).toBeVisible();
  const admin = await browser.newPage();
  await signInAsAdmin(admin, "/admin/people");
  const row = admin.getByRole("row").filter({ hasText: email });
  await row.getByRole("button", { name: "Make contributor" }).click();
  await expect(admin.getByRole("main").getByRole("status")).toContainText(
    "now a contributor",
  );
});

test("a contributor suggests who is speaking", async ({ page }) => {
  await signInByLink(page, email);
  await page.goto(speakersPath);
  const labels = page.locator(".meeting-transcript__speaker");
  await expect(labels).toHaveText([
    chair,
    /^Paul Savas\s+Commissioner\s+\(likely\)$/u,
    chair,
    "Speaker 3",
    "Speaker 4",
  ]);
  await page.getByRole("link", { name: "Suggest speakers’ names" }).click();
  await expectAccessible(page);
  // Long names in the lists still fit a phone.
  await page.setViewportSize({ width: 375, height: 812 });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    ),
  ).toBeLessThanOrEqual(0);
  const card = await page
    .getByRole("group", { name: "Speaker 2" })
    .boundingBox();
  const list = await page.getByLabel("Who is Speaker 2?").boundingBox();
  expect(list!.x + list!.width).toBeLessThan(card!.x + card!.width);
  // The name and title only show for someone who isn't listed.
  const fourth = page.getByRole("group", { name: "Speaker 4" });
  await expect(fourth.getByLabel("Title")).toBeHidden();
  await fourth.getByLabel("Who is Speaker 4?").selectOption("other");
  await fourth.getByLabel("Name").fill("Lena Ortiz");
  await page.getByLabel("Who is Speaker 3?").selectOption("commenter");
  await page.getByLabel("How do you know?").fill("The staff list.");
  await page.getByRole("button", { name: "Send for review" }).click();
  await expect(fourth).toContainText("Enter their title");
  await expectAccessible(page);
  await expect(fourth.getByLabel("Name")).toHaveValue("Lena Ortiz");
  await fourth.getByLabel("Title").fill("Budget Manager");
  await page.getByRole("button", { name: "Send for review" }).click();
  await expect(page.getByText("Your suggestion was sent")).toBeVisible();
});

test("an admin approves speakers' names and confirms another", async ({
  page,
}) => {
  await signInAsAdmin(page, "/review");
  const card = page.getByRole("article").filter({ hasText: "Lena Ortiz" });
  await expect(card).toContainText("A public commenter (not named)");
  await expectAccessible(page);
  await card.getByRole("button", { name: "Approve" }).click();
  await expect(page.getByText("Approved", { exact: true })).toBeVisible();
  await page.goto(speakersPath);
  await page.getByRole("link", { name: "Name the speakers" }).click();
  await page
    .getByLabel("Who is Speaker 2?")
    .selectOption({ label: "Paul Savas, Commissioner" });
  await page.getByRole("button", { name: "Save names" }).click();
  await expect(page.getByText("The change is live")).toBeVisible();
  await expect(page.locator(".meeting-transcript__speaker")).toHaveText([
    chair,
    /^Paul Savas\s+Commissioner\s+\(confirmed by a person\)$/u,
    chair,
    "Public commenter 1",
    /^Lena Ortiz\s+Budget Manager\s+\(confirmed by a person\)$/u,
  ]);
  // Names aren't part of the text, so finding them finds nothing.
  await page.getByLabel("Find in the transcript").fill("Ortiz");
  await expect(page.getByTestId("transcript-matches")).toHaveText(
    "No paragraphs mention “Ortiz”.",
  );
});

test("public excerpts and Markdown carry approved corrections without naming commenters", async ({
  request,
}) => {
  const path = "/meetings/meeting_01m9nx1hnafqv8dves3cspeak0";
  // Skip the anonymous edge copy populated before the approval.
  const options = { headers: { cookie: "visitor=returning" } };
  const response = await request.get(
    `/v1${path}/transcript?start=0&end=30000`,
    options,
  );
  const { passages, speakers } = await response.json();
  expect(speakers).toContainEqual({
    speaker: 3,
    status: "commenter",
    name: null,
    role: null,
  });
  expect(passages[0].turns[1].attribution).toMatchObject({
    speaker: 2,
    name: "Paul Savas",
    status: "confirmed",
  });
  expect(passages[0].turns[3].attribution).toMatchObject({
    speaker: 3,
    name: null,
    status: "commenter",
  });
  const markdown = await (
    await request.get(path + "/record.md", options)
  ).text();
  expect(markdown).toContain("Speaker 2 (Paul Savas, confirmed)");
  expect(markdown).toContain("Speaker 3 (public commenter)");
});
