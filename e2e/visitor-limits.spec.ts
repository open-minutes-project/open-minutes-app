/** What signing in and contributing refuse to anyone signed out (ADR 0012). */
import { expect, test } from "@playwright/test";

const meetingId = "meeting_01m9nx1hnafqv8dves3c34zq0m";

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
