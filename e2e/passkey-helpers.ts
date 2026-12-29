import { expect, type Page } from "@playwright/test";

/**
 * Register, use and revoke a passkey on the freshly enrolled account.
 * @param page The admin security page.
 * @returns Nothing, with the admin signed out.
 */
export async function checkPasskey(page: Page): Promise<void> {
  const context = page.context();
  const client = await context.newCDPSession(page);
  await client.send("WebAuthn.enable");
  await client.send("WebAuthn.addVirtualAuthenticator", {
    options: {
      protocol: "ctap2",
      transport: "internal",
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: true,
      automaticPresenceSimulation: true,
    },
  });

  await page.getByLabel("Passkey name").fill("Test device");
  await page.getByRole("button", { name: "Add passkey" }).click();
  const row = page.getByRole("listitem").filter({ hasText: "Test device" });
  await expect(row).toBeVisible();

  await context.clearCookies();
  await page.goto("/admin/sign-in?next=/admin/security", {
    waitUntil: "networkidle",
  });
  const useKey = page.getByRole("button", { name: "Use a passkey" });
  await useKey.click();
  await expect(page).toHaveURL(/\/admin\/security$/u);
  expect((await page.request.get("/api/admin/people")).status()).toBe(200);
  await row.getByRole("button", { name: "Remove" }).click();
  await row.getByRole("button", { name: "Confirm removal" }).click();
  await expect(row).toHaveCount(0);

  await context.clearCookies();
  await page.goto("/admin/sign-in", { waitUntil: "networkidle" });
  await useKey.click();
  await expect(page.getByRole("alert")).toContainText(
    "Passkey sign-in didn't finish",
  );
  expect((await page.request.get("/api/admin/me")).status()).toBe(401);
}
