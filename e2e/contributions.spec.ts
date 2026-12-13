/**
 * Roles and contributions (ADR 0012), end to end: a reader signs in by email
 * link and asks to contribute, an admin promotes them, they suggest a change,
 * and the admin approves it. Runs in order, since each step needs the last.
 */
import { expect, test, type Page } from "@playwright/test";

import { expectAccessible, signInAsAdmin } from "./admin-helpers.ts";

const meetingId = "meeting_01m9nx1hnafqv8dves3c34zq0m";
const meetingPath = `/meetings/${meetingId}/business-meeting-2026-12-03`;
const originalLocation = "2051 Kaen Road #409, Oregon City";
// A new address each run, so per-address sign-in limits never carry over.
const email = `e2e-reader-${Date.now()}@example.org`;

test.describe.configure({ mode: "serial" });

/**
 * Signs in by email link. The e2e server keeps links instead of sending
 * them, and serves the latest at `/api/e2e/sign-in-token`.
 * @param page The page.
 * @param address The address to sign in with.
 * @returns Nothing; ends on the account page.
 */
async function signInByLink(page: Page, address: string): Promise<void> {
  await page.goto("/sign-in");
  await page.getByLabel("Email address").fill(address);
  await page.getByRole("button", { name: "Email me a link" }).click();
  await expect(
    page.getByRole("heading", { name: "Check your email" }),
  ).toBeVisible();
  const response = await page.request.get(
    `/api/e2e/sign-in-token?email=${encodeURIComponent(address)}`,
  );
  const { token } = (await response.json()) as { token: string };
  await page.goto(`/sign-in/confirm?token=${encodeURIComponent(token)}`);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/account$/u);
}

test("visitors see Report a problem, which asks them to sign in", async ({
  page,
}) => {
  await page.goto(meetingPath);
  const improve = page.getByRole("navigation", { name: "Improve this page" });
  await expect(improve.getByRole("link")).toHaveText(["Report a problem"]);
  await improve.getByRole("link", { name: "Report a problem" }).click();
  await expect(page).toHaveURL(/\/sign-in\?next=/u);
  await expectAccessible(page);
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
  const improve = page.getByRole("navigation", { name: "Improve this page" });
  await expect(improve.getByRole("link")).toHaveText(["Report a problem"]);
  await improve.getByRole("link", { name: "Report a problem" }).click();
  await expectAccessible(page);
  await page.getByLabel("What's wrong?").fill("The video link is broken.");
  await page.getByRole("button", { name: "Send report" }).click();
  await expect(page.getByText("Your report was sent")).toBeVisible();
  const suggest = await page.request.post("/proposals/meeting", {
    form: { meeting: meetingId },
    maxRedirects: 0,
  });
  expect(suggest.status()).toBe(403);
});

test("an admin makes the reader a contributor", async ({ page }) => {
  await signInAsAdmin(page, "/admin/people");
  await expectAccessible(page);
  const row = page.getByRole("row").filter({ hasText: email });
  await expect(row).toContainText("I go to every county meeting.");
  await row.getByRole("button", { name: "Make contributor" }).click();
  await expect(page.getByRole("status")).toContainText("now a contributor");
});

test("a contributor suggests a change, and it waits for review", async ({
  page,
}) => {
  await signInByLink(page, email);
  await page.goto(meetingPath);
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
    page.getByRole("definition").filter({ hasText: originalLocation }),
  ).toBeVisible();
});

test("an admin approves it, and the meeting shows the correction", async ({
  page,
}) => {
  await signInAsAdmin(page, "/review");
  await expectAccessible(page);
  const card = page
    .getByRole("article")
    .filter({ hasText: "Public Services Building, Room 1" });
  await card.getByRole("button", { name: "Approve" }).click();
  await expect(page.getByText("Approved and applied")).toBeVisible();
  const report = page
    .getByRole("article")
    .filter({ hasText: "The video link is broken." });
  await report.getByRole("button", { name: "Mark as handled" }).click();

  await page.goto(meetingPath);
  await expect(
    page.getByRole("definition").filter({ hasText: "Room 1" }),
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
