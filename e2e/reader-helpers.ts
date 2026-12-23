import { expect, type Page } from "@playwright/test";

/**
 * Signs in by email link. The e2e server keeps links instead of sending
 * them, and serves the latest at `/api/e2e/sign-in-token`.
 * @param page The page.
 * @param address The address to sign in with.
 * @returns Nothing; ends on the account page.
 */
export async function signInByLink(page: Page, address: string): Promise<void> {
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
