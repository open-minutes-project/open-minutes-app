import { expect, type CDPSession, type Page } from "@playwright/test";

/** A stand-in for the device's fingerprint reader or screen lock. */
export interface Authenticator {
  /** Whether the person passes its check; when not, the prompt fails. */
  setPasses(passes: boolean): Promise<void>;
}

/**
 * Give a page an authenticator that answers every prompt.
 * @param page The page.
 * @returns A way to make it refuse.
 */
export async function addAuthenticator(page: Page): Promise<Authenticator> {
  const client: CDPSession = await page.context().newCDPSession(page);
  await client.send("WebAuthn.enable");
  const { authenticatorId } = await client.send(
    "WebAuthn.addVirtualAuthenticator",
    {
      options: {
        protocol: "ctap2",
        transport: "internal",
        hasResidentKey: true,
        hasUserVerification: true,
        isUserVerified: true,
        automaticPresenceSimulation: true,
      },
    },
  );
  return {
    setPasses: async (isUserVerified) => {
      await client.send("WebAuthn.setUserVerified", {
        authenticatorId,
        isUserVerified,
      });
    },
  };
}

/**
 * Register a passkey on the freshly enrolled account.
 * @param page The admin security page.
 * @returns Nothing.
 */
export async function registerPasskey(page: Page): Promise<void> {
  await addAuthenticator(page);
  await page.getByLabel("Passkey name").fill("Test device");
  await page.getByRole("button", { name: "Add passkey" }).click();
  const row = page.getByRole("listitem").filter({ hasText: "Test device" });
  await expect(row).toBeVisible();
}

/**
 * Sign in with the registered passkey and remove it.
 * @param page The signed-in admin page.
 * @returns Nothing.
 */
export async function useAndRemovePasskey(page: Page): Promise<void> {
  const row = page.getByRole("listitem").filter({ hasText: "Test device" });
  await page.context().clearCookies();
  await page.goto("/admin/sign-in?next=/admin/security", {
    waitUntil: "networkidle",
  });
  const useKey = page.getByRole("button", { name: "Use a passkey" });
  await useKey.click();
  await expect(page).toHaveURL((url) => url.pathname === "/admin/security");
  expect((await page.request.get("/api/admin/people")).status()).toBe(200);
  await row.getByRole("button", { name: "Remove" }).click();
  await row.getByRole("button", { name: "Confirm removal" }).click();
  await expect(row).toHaveCount(0);
}

/**
 * Check that the authenticator's retained credential no longer works.
 * @param page The sign-in page after signing out.
 * @returns Nothing.
 */
export async function checkRevokedPasskey(page: Page): Promise<void> {
  await page.getByRole("button", { name: "Use a passkey" }).click();
  await expect(page.getByRole("alert")).toContainText(
    "Passkey sign-in didn't finish",
  );
  expect((await page.request.get("/api/admin/me")).status()).toBe(401);
}
