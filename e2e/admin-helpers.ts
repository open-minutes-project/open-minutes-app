/**
 * Shared steps for the admin specs. Specs run one after another in CI against
 * one server, so sign-ins share Better Auth's rate limit.
 */
import { AxeBuilder } from "@axe-core/playwright";
import { expect, type Page } from "@playwright/test";

import { e2eAdmin } from "../playwright.config.ts";

/**
 * Signs in as the e2e admin, waiting out the sign-in rate limit if other
 * specs just used it.
 * @param page The page.
 * @param next The admin path to land on, such as `/admin/sources`.
 * @param attemptsLeft Tries before giving up.
 * @returns Nothing.
 */
export async function signInAsAdmin(
  page: Page,
  next: string,
  attemptsLeft = 3,
): Promise<void> {
  await page.goto(`/admin/sign-in?next=${encodeURIComponent(next)}`, {
    waitUntil: "networkidle",
  });
  await submitAdminSignIn(page, next, attemptsLeft);
}

/**
 * Submit the sign-in form already open, including device authorization.
 * @param page The sign-in form.
 * @param next The full return path.
 * @param attemptsLeft Tries before giving up on the test rate limit.
 * @returns Nothing.
 */
export async function submitAdminSignIn(
  page: Page,
  next: string,
  attemptsLeft = 3,
): Promise<void> {
  await page.getByLabel("Email").fill(e2eAdmin.email);
  await page.getByLabel("Password").fill(e2eAdmin.password);
  await page.getByRole("button", { name: "Sign in" }).click();
  const outcome = await Promise.race([
    page
      .waitForURL((url) => url.pathname + url.search === next)
      .then(() => "in" as const),
    page
      .getByText("Too many attempts")
      .waitFor()
      .then(() => "limited" as const),
  ]);
  if (outcome === "in") return;
  if (attemptsLeft <= 1) throw new Error("Couldn't sign in: rate limited");
  await page.waitForTimeout(10_000);
  await signInAsAdmin(page, next, attemptsLeft - 1);
}

/**
 * Fails the test if axe finds WCAG 2.2 AA problems on the page.
 * @param page The page, loaded.
 * @returns Nothing.
 */
export async function expectAccessible(page: Page): Promise<void> {
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  expect(results.violations).toEqual([]);
}

/**
 * Checks the current page against WCAG 2.2 AA in light and dark mode.
 * @param page The page, on the state to check.
 * @returns When both checks passed.
 */
export async function expectAccessibleInBoth(page: Page): Promise<void> {
  await expectAccessible(page);
  await page.emulateMedia({ colorScheme: "dark" });
  await expectAccessible(page);
  await page.emulateMedia({ colorScheme: "light" });
}
