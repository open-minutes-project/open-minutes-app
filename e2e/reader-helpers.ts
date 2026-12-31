import { expect, test, type Page } from "@playwright/test";

let visitors = 0;

/**
 * Makes sure someone with an email address has an account.
 * @param page The page.
 * @param address Their address.
 * @returns A recovery code that signs in to it; older codes stop working.
 */
async function readerCode(page: Page, address: string): Promise<string> {
  const made = await page.request.post("/api/e2e/reader", {
    data: { email: address },
  });
  return ((await made.json()) as { code: string }).code;
}

/**
 * Signs in as a reader whose account has an email address, making the account
 * the first time.
 * @param page The page.
 * @param address The address, which tells accounts apart.
 * @returns Nothing; ends on the account page.
 */
export async function signInAsReader(
  page: Page,
  address: string,
): Promise<void> {
  const code = await readerCode(page, address);
  // Each IP address may try ten codes in 15 minutes.
  const ip = `203.0.113.${(process.pid + ++visitors) % 250}`;
  const signedIn = await page.request.post("/api/auth/sign-in/recovery-code", {
    data: { code },
    headers: {
      "cf-connecting-ip": ip,
      origin: test.info().project.use.baseURL ?? "",
    },
  });
  expect(signedIn.ok()).toBe(true);
  await page.goto("/account");
  await expect(page).toHaveURL(/\/account$/u);
}

/**
 * Signs in from the open sign-in page, which then leads to the page that
 * asked for it.
 * @param page The page, showing the ways to sign in.
 * @param address The account's address.
 * @returns Nothing.
 */
export async function finishSignIn(page: Page, address: string): Promise<void> {
  const code = await readerCode(page, address);
  await page.getByRole("link", { name: "Use a recovery code" }).click();
  await page.waitForLoadState("networkidle");
  await page.getByLabel("Recovery code").fill(code);
  await page.getByRole("button", { name: "Sign in" }).click();
}
