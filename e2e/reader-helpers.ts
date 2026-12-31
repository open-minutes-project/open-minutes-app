import { expect, type Page } from "@playwright/test";

/**
 * Signs in by email link. The e2e server keeps links instead of sending
 * them, and serves the latest at `/api/e2e/sign-in-link`.
 * @param page The page.
 * @param address The address to sign in with.
 * @returns Nothing; ends on the account page.
 */
export async function signInByLink(page: Page, address: string): Promise<void> {
  await page.goto("/sign-in");
  await finishSignInByLink(page, address);
  await expect(page).toHaveURL(/\/account$/u);
}

/**
 * Asks for a link on the open sign-in form, then opens it and signs in. The
 * account is made first, since links no longer create one (ADR 0026).
 * @param page The page, showing the sign-in form.
 * @param address The address to sign in with.
 */
export async function finishSignInByLink(
  page: Page,
  address: string,
): Promise<void> {
  await page.request.post("/api/e2e/reader", { data: { email: address } });
  await page.getByLabel("Email address").fill(address);
  await page.getByRole("button", { name: "Email me a link" }).click();
  await expect(
    page.getByRole("heading", { name: "Check your email" }),
  ).toBeVisible();
  const response = await page.request.get(
    `/api/e2e/sign-in-link?email=${encodeURIComponent(address)}`,
  );
  const { path } = (await response.json()) as { path: string };
  await page.goto(path);
  await page.getByRole("button", { name: "Sign in" }).click();
}
