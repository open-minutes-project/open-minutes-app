/**
 * Suggestions from any account (ADR 0028), end to end: readers name a speaker
 * and report a wrong link, nothing shows until an admin approves, and the
 * readers see both outcomes. Runs in order, since each step needs the last.
 */
import {
  expect,
  test,
  type APIRequestContext,
  type Browser,
  type Page,
} from "@playwright/test";

import { expectAccessibleInBoth, signInAsAdmin } from "./admin-helpers.ts";
import { signInByLink } from "./reader-helpers.ts";

const meetingId = "meeting_01m9nx1hnafqv8dves3cread00";
const path = `/meetings/${meetingId}/reader-suggestions-meeting-2018-05-03`;
const agenda = "artifact_01m9nx1hnvfzzzzzzzzzread02";
const minutes = "artifact_01m9nx1hnvfzzzzzzzzzread03";
const transcript = "artifact_01m9nx1hnvfzzzzzzzzzread01";
const run = Date.now();
const right = `https://records.example.net/${run}/right-agenda.pdf`;
const name = `Nadia Quill${run}`;

test.describe.configure({ mode: "serial" });
// Each address of a visitor's may ask for only a few sign-in links an hour.
test.use({
  extraHTTPHeaders: { "cf-connecting-ip": `10.36.${run % 250}.7` },
});

/** Each reader's cookies, so they sign in once. */
const signedIn = new Map<string, Awaited<ReturnType<typeof stateOf>>>();

/**
 * A page's cookies.
 * @param page The page.
 * @returns Its storage state.
 */
function stateOf(page: Page) {
  return page.context().storageState();
}

/**
 * Opens a page signed in as a reader.
 * @param browser The browser.
 * @param who Which reader.
 * @returns The page.
 */
async function asReader(browser: Browser, who: string): Promise<Page> {
  const storageState = signedIn.get(who);
  const context = await browser.newContext({
    ...(storageState ? { storageState } : {}),
    extraHTTPHeaders: { "cf-connecting-ip": `10.36.${run % 250}.7` },
  });
  const page = await context.newPage();
  if (!storageState) {
    await signInByLink(page, `e2e-${who}-${run}@example.org`);
    signedIn.set(who, await stateOf(page));
  }
  return page;
}

/**
 * Everything the public can read about the meeting, never from a cache.
 * @param request The request context.
 * @returns The page, API, transcript, record file and search as one text.
 */
async function publicText(request: APIRequestContext): Promise<string> {
  const addresses = [
    path,
    `/api/meetings/${meetingId}`,
    `/v1/meetings/${meetingId}`,
    `/v1/meetings/${meetingId}/transcript`,
    `/meetings/${meetingId}/record.md`,
    "/search?q=culvert",
    `/search?q=${encodeURIComponent(name)}`,
  ];
  const bodies = await Promise.all(
    addresses.map(async (address) => {
      const response = await request.get(address, {
        headers: { cookie: "visitor=returning" },
      });
      // The search page repeats what was asked for.
      const text = await response.text();
      return address.includes("Nadia") ? "" : text;
    }),
  );
  return bodies.join("\n");
}

test("visitors see Wrong link?, which asks them to sign in", async ({
  page,
  request,
}) => {
  await page.goto(path);
  await page.getByRole("link", { name: /^Records/u }).click();
  await page.getByRole("link", { name: "Wrong link? Agenda" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Sign in to report a wrong link",
  );
  const response = await request.post("/proposals/link", {
    form: { record: agenda, problem: "broken", url: "", note: "" },
    maxRedirects: 0,
  });
  expect(response.status()).toBe(401);
});

test("a reader reports a wrong link, and the right one", async ({
  browser,
}) => {
  const page = await asReader(browser, "ruth");
  await page.goto(path);
  await page.getByRole("link", { name: /^Records/u }).click();
  await page.getByRole("link", { name: "Wrong link? Agenda" }).click();
  await expect(page.getByLabel("What's wrong with it?")).toBeVisible();
  await expect(page.getByRole("definition").first()).toHaveText("Agenda");
  await expectAccessibleInBoth(page);
  await page
    .getByLabel("What's wrong with it?")
    .selectOption("It opens a different meeting");
  await page
    .getByLabel("Right web address")
    .fill("https://example.org/e2e/readers-agenda.pdf");
  await page.getByRole("button", { name: "Send for review" }).click();
  await expect(page.getByText("That's the address we have now")).toBeVisible();
  await expectAccessibleInBoth(page);
  await page.getByLabel("Right web address").fill(right);
  await page.getByLabel("Anything else?").fill("It's on the clerk's page.");
  await page.getByRole("button", { name: "Send for review" }).click();
  await expect(page.getByText("Your report was sent")).toBeVisible();

  // An address must be https, and carry no sign-in.
  for (const url of ["http://example.org/a", "https://a:b@example.org/a"]) {
    // oxlint-disable-next-line no-await-in-loop -- one after another
    const refused = await page.request.post("/proposals/link", {
      form: { record: agenda, problem: "broken", url, note: "" },
      maxRedirects: 0,
    });
    expect(refused.headers().location).toContain("error=url");
  }
});

test("another reader reports the same link, and one more", async ({
  browser,
}) => {
  const page = await asReader(browser, "sam");
  for (const [record, note] of [
    [agenda, "Same here."],
    [minutes, "I can't open it."],
  ] as const) {
    // oxlint-disable-next-line no-await-in-loop -- one after another
    await page.goto(`/links/suggest?record=${record}`);
    // oxlint-disable-next-line no-await-in-loop -- one after another
    await page.getByLabel("What's wrong with it?").selectOption("broken");
    // oxlint-disable-next-line no-await-in-loop -- one after another
    await page.getByLabel("Anything else?").fill(note);
    // oxlint-disable-next-line no-await-in-loop -- one after another
    await page.getByRole("button", { name: "Send for review" }).click();
    // oxlint-disable-next-line no-await-in-loop -- one after another
    await expect(page.getByText("Your report was sent")).toBeVisible();
  }
});

test("a reader names a speaker, up to 5 at a time", async ({ browser }) => {
  const page = await asReader(browser, "ruth");
  await page.goto(path);
  await page.getByRole("link", { name: "Suggest speakers’ names" }).click();
  await expect(page.getByText("up to 5 speakers at a time")).toBeVisible();
  await expectAccessibleInBoth(page);
  const all = [1, 2, 3, 4, 5, 6];
  for (const n of all) {
    // oxlint-disable-next-line no-await-in-loop -- one after another
    await page.getByLabel(`Who is Speaker ${n}?`).selectOption("commenter");
  }
  await page.getByLabel("How do you know?").fill("I was there.");
  await page.getByRole("button", { name: "Send for review" }).click();
  await expect(
    page.getByText("You can name up to 5 speakers at a time", { exact: true }),
  ).toBeVisible();
  await expectAccessibleInBoth(page);
  for (const n of all) {
    // oxlint-disable-next-line no-await-in-loop -- one after another
    await page
      .getByLabel(`Who is Speaker ${n}?`)
      .selectOption(n === 1 ? "other" : "");
  }
  const first = page.getByRole("group", { name: "Speaker 1" });
  await first.getByLabel("Name").fill(name);
  await first.getByLabel("Title").fill("Public Works Director");
  await page.getByRole("button", { name: "Send for review" }).click();
  await expect(page.getByText("Your suggestion was sent")).toBeVisible();
});

test("nothing new is public before an admin approves it", async ({
  request,
}) => {
  const text = await publicText(request);
  expect(text).toContain("readers-agenda.pdf");
  expect(text).not.toContain(right);
  expect(text).not.toContain(name);
  expect(text).not.toContain("clerk's page");
});

test("an admin approves the link once for both, and rejects the name", async ({
  page,
}) => {
  await signInAsAdmin(page, "/review");
  await page.getByRole("link", { name: "Readers", exact: true }).click();
  await expect(page).toHaveURL(/from=reader/u);
  const link = page.getByRole("article").filter({ hasText: right });
  await expect(link).toHaveCount(1);
  await expect(link).toContainText("readers-agenda.pdf");
  await expect(link).toContainText("Unfamiliar site");
  await expect(link).toContainText("Waiting to be checked again");
  await expect(link).toContainText("Same here.");
  await expect(link).toContainText("(Reader)");
  await expectAccessibleInBoth(page);

  // One without an address to use can't be approved.
  const broken = page
    .getByRole("article")
    .filter({ hasText: "readers-minutes.pdf" });
  await broken.getByRole("button", { name: "Replace the link" }).click();
  await expect(broken).toContainText("Give the right address");
  await expectAccessibleInBoth(page);
  await broken.getByRole("button", { name: "Mark as handled" }).click();
  await expect(page.getByText("Marked as handled")).toBeVisible();

  await link.getByRole("button", { name: "Replace the link" }).click();
  await expect(page.getByText("Approved", { exact: true })).toBeVisible();
  await expect(link).toHaveCount(0);

  const names = page.getByRole("article").filter({ hasText: name });
  await names
    .getByRole("button", { name: "Reject and remove wording" })
    .click();
  await expect(page.getByText("its wording removed")).toBeVisible();
});

test("the page leads to the right record, credited to a reader", async ({
  page,
  request,
}) => {
  await page.setExtraHTTPHeaders({ cookie: "visitor=returning" });
  await page.goto(path);
  const corrections = page.getByRole("region", { name: /Corrections/u });
  await expect(corrections).toContainText("by a reader, checked by an admin");
  await expect(corrections).toContainText("right-agenda.pdf");
  await expect(corrections).not.toContainText("clerk's page");
  await expectAccessibleInBoth(page);
  const text = await publicText(request);
  expect(text).toContain(right);
  expect(text).not.toContain(name);
});

test("the reader sees both outcomes", async ({ browser }) => {
  const page = await asReader(browser, "ruth");
  await page.goto("/account");
  const table = page.getByRole("table", {
    name: "Your suggestions and reports",
  });
  await expect(
    table.getByRole("row").filter({ hasText: "Wrong link" }),
  ).toContainText("Approved");
  await expect(
    table.getByRole("row").filter({ hasText: "Speakers' names" }),
  ).toContainText("Not accepted: It may name a member of the public");
  await expectAccessibleInBoth(page);
});

test("an admin can stop them all", async ({ page, browser }) => {
  await signInAsAdmin(page, "/review");
  await page
    .getByRole("button", { name: "Stop suggestions from readers" })
    .click();
  await expect(
    page.getByText("Suggestions from readers are stopped"),
  ).toBeVisible();
  const reader = await asReader(browser, "sam");
  await reader.goto(path);
  await expect(reader.getByRole("link", { name: /Wrong link/u })).toHaveCount(
    0,
  );
  await expect(
    reader.getByRole("link", { name: "Suggest speakers’ names" }),
  ).toHaveCount(0);
  const refused = await Promise.all([
    reader.request.get(`/api/speakers/${transcript}`),
    reader.request.post("/proposals/link", {
      form: { record: minutes, problem: "broken", url: "", note: "" },
      maxRedirects: 0,
    }),
  ]);
  expect(refused.map((r) => r.status())).toEqual([403, 403]);
  await page
    .getByRole("button", { name: "Let readers send suggestions" })
    .click();
  await expect(page.getByText("can send suggestions again")).toBeVisible();
});
