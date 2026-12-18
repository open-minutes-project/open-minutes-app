import { expect, test, type Page } from "@playwright/test";

import { e2eAdmin } from "../playwright.config.ts";
import { expectAccessible, signInAsAdmin } from "./admin-helpers.ts";

/**
 * Fills in and submits the sign-in form.
 * @param page The page, already on the sign-in form.
 * @param password The password to try.
 * @returns Nothing.
 */
async function signIn(page: Page, password: string): Promise<void> {
  await page.getByLabel("Email").fill(e2eAdmin.email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
}

test("admin pages send visitors to the sign-in form", async ({ page }) => {
  await page.goto("/admin");
  await expect(page).toHaveURL(/\/admin\/sign-in\?next=(%2F|\/)admin$/u);
  await expect(
    page.getByRole("heading", { level: 1, name: "Sign in" }),
  ).toBeVisible();
});

test("admin APIs refuse visitors", async ({ request }) => {
  const response = await request.get("/api/admin/me");
  expect(response.status()).toBe(401);
  expect((await request.get("/api/admin/backfill")).status()).toBe(401);
  expect((await request.get("/api/admin/overview")).status()).toBe(401);
  expect((await request.get("/api/admin/activity")).status()).toBe(401);
  const run = "/api/admin/activity/job_run_01m9v65n82eb490q55dpm29x4b";
  expect((await request.get(run)).status()).toBe(401);
  expect((await request.post(`${run}/retry`)).status()).toBe(401);
  expect((await request.post(`${run}/cancel`)).status()).toBe(401);
  expect((await request.post("/api/admin/jobs/links")).status()).toBe(401);
  const transcription =
    "/api/admin/meetings/meeting_01m9v650qyets935qkefhdyvdf/transcription";
  expect((await request.get(transcription)).status()).toBe(401);
  expect((await request.post(transcription)).status()).toBe(401);
});

test("public sign-up is refused", async ({ request }) => {
  const response = await request.post("/api/auth/sign-up/email", {
    data: {
      email: "someone@example.org",
      name: "Someone",
      password: "a long enough password",
    },
  });
  expect(response.ok()).toBe(false);
});

test("a wrong password is refused", async ({ page }) => {
  await page.goto("/admin/sign-in", { waitUntil: "networkidle" });
  await signIn(page, "not the password");
  await expect(page.getByRole("alert")).toBeVisible();
  await expect(page).toHaveURL(/\/admin\/sign-in/u);
});

test("the admin can sign in and out", async ({ page }) => {
  test.setTimeout(60_000);
  await signInAsAdmin(page, "/admin");
  await expect(page.getByTestId("signed-in-as")).toHaveText(
    `Signed in as ${e2eAdmin.email}.`,
  );

  await expect(
    page.getByRole("heading", { level: 2, name: "Background work" }),
  ).toBeVisible();

  // A full page load is rendered on the server with the session cookie.
  await page.reload();
  await expect(
    page.getByRole("heading", { level: 1, name: "Overview" }),
  ).toBeVisible();

  // Admin pages need a session, so axe checks them here rather than in
  // accessibility.spec.ts.
  const nav = page.getByTestId("admin-nav");
  await nav.getByRole("link", { name: "Archive and links" }).click();
  await expect(page.getByTestId("archive-summary")).toBeVisible();
  await expect(page.getByTestId("no-broken-links")).toBeVisible();
  await expectAccessible(page);
  await nav.getByRole("link", { name: "Email", exact: true }).click();
  await expect(page.getByTestId("email-month")).toContainText("included");
  await expectAccessible(page);
  await nav.getByRole("link", { name: "Content", exact: true }).click();
  await expect(page.getByTestId("content-counts")).toContainText("Bodies");
  await expectAccessible(page);
  await page.goto("/admin");
  await nav.getByRole("link", { name: "Recordings backfill" }).click();
  await expect(page.getByTestId("no-unmatched-videos")).toBeVisible();
  await expectAccessible(page);
  await page.goto("/admin");

  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/$/u);
  await page.goto("/admin");
  await expect(page).toHaveURL(/\/admin\/sign-in/u);
});
