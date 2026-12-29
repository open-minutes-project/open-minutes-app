/**
 * Roles and contributions (ADR 0012), end to end: a reader signs in by email
 * link and asks to contribute, an admin promotes them, they suggest a change,
 * and the admin approves it. Runs in order, since each step needs the last.
 */
import {
  expect,
  test,
  type Browser,
  type BrowserContext,
  type Page,
} from "@playwright/test";

import { expectAccessible, signInAsAdmin } from "./admin-helpers.ts";
import { finishSignInByLink, signInByLink } from "./reader-helpers.ts";

const meetingId = "meeting_01m9nx1hnafqv8dves3c34zq0m";
const meetingPath = `/meetings/${meetingId}/business-meeting-2026-12-03`;
const bodyPath =
  "/bodies/body_01m9nvzyrnf25txmtaj79548ze/housing-authority-board-of-commissioners";
const placePath =
  "/jurisdictions/jurisdiction_01m9nvzyrmf25txmqrqmgdywqe/clackamas-county";
const channelId = `UCe2e${String(Date.now()).padStart(19, "0")}`;
const originalLocation = "2051 Kaen Road #409, Oregon City";
// A new address each run, so per-address sign-in limits never carry over.
const email = `e2e-reader-${Date.now()}@example.org`;

test.describe.configure({ mode: "serial" });

/** The contributor's cookies, kept so later steps skip the per-address sign-in limit. */
let contributorState: Awaited<ReturnType<BrowserContext["storageState"]>>;

test("visitors see Report a problem, which asks them to sign in", async ({
  page,
}) => {
  await page.goto(meetingPath);
  await expect(page.getByRole("navigation", { name: "Admin" })).toHaveCount(0);
  const improve = page.getByRole("navigation", { name: "Improve this page" });
  await expect(improve.getByRole("link")).toHaveText(["Report a problem"]);
  await improve.getByRole("link", { name: "Report a problem" }).click();
  await expect(page).toHaveURL(/\/sign-in\?next=/u);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Sign in to report a problem",
  );
  await expectAccessible(page);

  // Signing in leads to the report, and so does asking again after a used link.
  // Its own address, since each may ask for only a few links an hour.
  await finishSignInByLink(page, `e2e-report-${Date.now()}@example.org`);
  await expect(page).toHaveURL(
    new RegExp(`/report\\?about=${meetingId}$`, "u"),
  );
  await page.goto(
    `/sign-in/confirm?token=used&next=${encodeURIComponent(`/report?about=${meetingId}`)}`,
  );
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByText("has expired or was already used")).toBeVisible();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Sign in to report a problem",
  );
});

test("signing in never leads to another site", async ({ page }) => {
  for (const next of ["//evil.example", "https://evil.example", "/\\evil"]) {
    // oxlint-disable-next-line no-await-in-loop -- one page, one at a time
    await page.goto(
      `/sign-in/confirm?token=x&next=${encodeURIComponent(next)}`,
    );
    // oxlint-disable-next-line no-await-in-loop
    await expect(page.locator('input[name="callbackURL"]')).toHaveValue(
      "/account",
    );
  }
});

test("writes refuse visitors", async ({ request }) => {
  const response = await request.post("/proposals/report", {
    form: { about: meetingId, note: "x" },
    maxRedirects: 0,
  });
  expect(response.status()).toBe(401);
  expect((await request.get("/api/review")).status()).toBe(401);
});

test("a reader signs in by link and asks to contribute", async ({ page }) => {
  await signInByLink(page, email);
  await expect(page.getByText("(Reader)")).toBeVisible();
  await expect(page.getByRole("link", { name: "Your account" })).toBeVisible();
  await expectAccessible(page);
  await page
    .getByLabel("Why would you like to contribute?")
    .fill("I go to every county meeting.");
  await page.getByRole("button", { name: "Ask to contribute" }).click();
  await expect(page.getByText("Request sent")).toBeVisible();
});

test("a reader can report a problem but not suggest changes", async ({
  page,
}) => {
  await signInByLink(page, email);
  await page.goto(meetingPath);
  await expect(page.getByRole("navigation", { name: "Admin" })).toHaveCount(0);
  const improve = page.getByRole("navigation", { name: "Improve this page" });
  await expect(improve.getByRole("link")).toHaveText(["Report a problem"]);
  await improve.getByRole("link", { name: "Report a problem" }).click();
  // Wait for the form, or the check runs on the meeting page being left.
  await expect(page.getByLabel("What's wrong?")).toBeVisible();
  await expectAccessible(page);
  await page.getByLabel("What's wrong?").fill("The video link is broken.");
  await page.getByRole("button", { name: "Send report" }).click();
  await expect(page.getByText("Your report was sent")).toBeVisible();
  const suggest = await page.request.post("/proposals/meeting", {
    form: { meeting: meetingId },
    maxRedirects: 0,
  });
  expect(suggest.status()).toBe(403);
  const adminRead = await page.request.get(`/api/admin/meetings/${meetingId}`);
  const adminWrite = await page.request.put(
    `/api/admin/meetings/${meetingId}`,
    {
      data: {},
    },
  );
  expect(adminRead.status()).toBe(403);
  expect(adminWrite.status()).toBe(403);
});

test("an admin makes the reader a contributor", async ({ page }) => {
  await signInAsAdmin(page, "/admin/people");
  await expectAccessible(page);
  const row = page.getByRole("row").filter({ hasText: email });
  await expect(row).toContainText("I go to every county meeting.");
  await row.getByRole("button", { name: "Make contributor" }).click();
  await expect(page.getByRole("main").getByRole("status")).toContainText(
    "now a contributor",
  );
});

test("a contributor suggests a change, and it waits for review", async ({
  page,
}) => {
  await signInByLink(page, email);
  await page.goto(meetingPath);
  await expect(page.getByRole("navigation", { name: "Admin" })).toHaveCount(0);
  await page.getByRole("link", { name: "Suggest a change" }).click();
  await expect(
    page.getByRole("heading", { level: 1, name: /Suggest a change/u }),
  ).toBeVisible();
  await expectAccessible(page);
  await expect(page.getByLabel("Where (optional)")).toHaveValue(
    originalLocation,
  );
  await expect(page.getByLabel("Start time")).toHaveValue("10:00");
  await page
    .getByLabel("Where (optional)")
    .fill("Public Services Building, Room 1");
  await page
    .getByLabel("Why is this right?")
    .fill("The county moved the meeting; see its notice.");
  await page.getByRole("button", { name: "Send for review" }).click();
  await expect(page.getByText("Your suggestion was sent")).toBeVisible();
  await expect(
    page.getByTestId("meeting-facts").getByText(originalLocation),
  ).toBeVisible();
  contributorState = await page.context().storageState();
});

/**
 * Opens a page signed in as the contributor.
 * @param browser The browser.
 * @returns The page.
 */
async function asContributor(browser: Browser): Promise<Page> {
  const context = await browser.newContext({ storageState: contributorState });
  return context.newPage();
}

test("a contributor suggests a missing record", async ({ browser }) => {
  const page = await asContributor(browser);
  await page.goto(meetingPath);
  await page.getByRole("link", { name: "Suggest a missing record" }).click();
  // The check would otherwise run on the page being left.
  await expect(page.getByLabel("What is it?")).toBeVisible();
  await expectAccessible(page);
  await page.getByLabel("What is it?").selectOption("minutes");
  await page
    .getByLabel("Web address")
    .fill("https://example.org/e2e-minutes.pdf");
  await page.getByLabel("Where did you find it?").fill("The clerk's page.");
  await page.getByRole("button", { name: "Send for review" }).click();
  await expect(page.getByText("Your suggestion was sent")).toBeVisible();
});

test("a contributor suggests a recording channel", async ({ browser }) => {
  const page = await asContributor(browser);
  const handle = await page.request.post("/proposals/channel", {
    form: {
      about: "body_01m9nvzyrnf25txmtaj79548ze",
      channel: "https://www.youtube.com/@nope",
      titleIncludes: "",
      reason: "Their site links it.",
    },
    maxRedirects: 0,
  });
  expect(handle.headers().location).toContain("error=channel");

  await page.goto(bodyPath);
  await page.getByRole("link", { name: "Suggest a recording channel" }).click();
  await expectAccessible(page);
  await page
    .getByLabel("YouTube channel")
    .fill(`https://www.youtube.com/channel/${channelId}`);
  await page
    .getByLabel("How do you know it's theirs?")
    .fill("Their site links it.");
  await page.getByRole("button", { name: "Send for review" }).click();
  await expect(page.getByText("Your suggestion was sent")).toBeVisible();
});

test("a contributor suggests a public body", async ({ browser }) => {
  const page = await asContributor(browser);
  await page.goto(placePath);
  await page.getByRole("link", { name: "Suggest a public body" }).click();
  await expectAccessible(page);
  await page.getByLabel("Name").fill("E2E Water District");
  await page.getByLabel("Website").fill("https://example.org/water");
  await page
    .getByLabel("Anything else we should know?")
    .fill("Agendas are on its website.");
  await page.getByRole("button", { name: "Send for review" }).click();
  await expect(page.getByText("Suggestion sent")).toBeVisible();
  await expect(
    page.getByRole("rowheader", { name: /Public body or place/u }),
  ).toHaveCount(1);
});

test("an admin approves the change and handles the report", async ({
  page,
}) => {
  await signInAsAdmin(page, "/review");
  await expectAccessible(page);
  const card = page
    .getByRole("article")
    .filter({ hasText: "Public Services Building, Room 1" });
  await card.getByRole("button", { name: "Approve" }).click();
  await expect(page.getByText("Approved", { exact: true })).toBeVisible();
  const report = page
    .getByRole("article")
    .filter({ hasText: "The video link is broken." });
  await report.getByRole("button", { name: "Mark as handled" }).click();
});

test("an admin decides the other suggestions", async ({ page }) => {
  await signInAsAdmin(page, "/review");
  const channel = page.getByRole("article").filter({ hasText: channelId });
  await channel.getByRole("button", { name: "Approve" }).click();
  await expect(page.getByText("Approved", { exact: true })).toBeVisible();
  const record = page
    .getByRole("article")
    .filter({ hasText: "e2e-minutes.pdf" });
  await record
    .getByLabel("Note (optional)")
    .fill("Not this meeting's minutes.");
  await record.getByRole("button", { name: "Reject" }).click();
  await expect(page.getByText("Rejected", { exact: true })).toBeVisible();
  const place = page
    .getByRole("article")
    .filter({ hasText: "E2E Water District" });
  await expect(place.getByRole("link", { name: "Add a place" })).toBeVisible();
  await expectAccessible(page);
  await place.getByRole("button", { name: "Reject" }).click();
  await expect(page.getByText("Say why it's rejected")).toBeVisible();
});

test("the meeting shows the approved correction", async ({ page }) => {
  await signInAsAdmin(page, "/review");
  await page.goto(meetingPath);
  await expect(
    page.getByTestId("meeting-facts").getByText("Room 1"),
  ).toBeVisible();
  const corrections = page.getByRole("region", { name: /Corrections/u });
  await expect(corrections).toContainText(
    "by a contributor, checked by an admin",
  );
  await expectAccessible(page);

  // Put the seeded meeting back for other specs, as an admin edit.
  await page.getByRole("link", { name: "Edit meeting details" }).click();
  await page.getByLabel("Where (optional)").fill(originalLocation);
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByText("The change is live")).toBeVisible();
});

test("the admin security page offers a second sign-in step", async ({
  page,
}) => {
  await signInAsAdmin(page, "/admin/security");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expectAccessible(page);
});
