/**
 * An admin's second factor in the browser, on an account of its own: set it
 * up, sign in with it, recover with a backup code, and reset everything.
 */
import { createHmac } from "node:crypto";

import { expect, test, type Page } from "@playwright/test";

import { e2eDisposableAdmin } from "../playwright.config.ts";
import { expectAccessible } from "./admin-helpers.ts";
import {
  registerPasskey,
  useAndRemovePasskey,
  checkRevokedPasskey,
} from "./passkey-helpers.ts";

/**
 * The code an authenticator app shows now.
 * @param secret The base32 key.
 * @returns Six digits.
 */
function codeFor(secret: string): string {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  const bits = [...secret]
    .map((c) => alphabet.indexOf(c).toString(2).padStart(5, "0"))
    .join("");
  const key = Buffer.from(
    (bits.match(/.{8}/gu) ?? []).map((b) => Number.parseInt(b, 2)),
  );
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30_000)));
  const digest = createHmac("sha1", key).update(counter).digest();
  const offset = digest.readUInt8(digest.length - 1) % 16;
  const number = (digest.readUInt32BE(offset) % 2 ** 31) % 1_000_000;
  return String(number).padStart(6, "0");
}

/**
 * Enters the disposable admin's email and password, waiting out the sign-in
 * rate limit if other specs just used it.
 * @param page The page.
 * @param attemptsLeft Tries before giving up.
 * @returns Nothing, once the password is accepted.
 */
async function enterPassword(page: Page, attemptsLeft = 3): Promise<void> {
  await page.goto("/admin/sign-in?next=/admin/security", {
    waitUntil: "networkidle",
  });
  await page.getByLabel("Email").fill(e2eDisposableAdmin.email);
  await page.getByLabel("Password").fill(e2eDisposableAdmin.password);
  const answered = page.waitForResponse("**/api/auth/sign-in/email");
  await page.getByRole("button", { name: "Sign in" }).click();
  const status = (await answered).status();
  if (status !== 429) {
    expect(status).toBe(200);
    return;
  }
  expect(attemptsLeft).toBeGreaterThan(1);
  await page.waitForTimeout(10_000);
  await enterPassword(page, attemptsLeft - 1);
}

/**
 * Sets up a second factor.
 * @param page The security page, signed in.
 * @returns The key and the backup codes.
 */
async function enroll(page: Page) {
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Sign-in security",
  );
  await page.getByLabel("Password").fill(e2eDisposableAdmin.password);
  await page.getByRole("button", { name: "Set up" }).click();
  const secret = (await page.locator("code.secret").textContent()) ?? "";
  const backupCodes = await page.locator(".codes code").allTextContents();
  await expectAccessible(page);
  await page.getByRole("textbox", { name: "Code" }).fill(codeFor(secret));
  await page.getByRole("button", { name: "Turn on" }).click();
  await expect(page.getByText("Second factor is on.")).toBeVisible();
  return { secret, backupCodes };
}

test("an admin can use both a password with a backup code and a passkey, then revoke access", async ({
  page,
}) => {
  test.setTimeout(90_000);
  await enterPassword(page);
  await page.waitForURL("**/admin/security");
  const { backupCodes } = await enroll(page);
  await registerPasskey(page);

  // The password alone no longer opens anything.
  await page.context().clearCookies();
  await enterPassword(page);
  await page.getByRole("button", { name: "Use a backup code" }).click();
  const locked = await page.request.get("/api/admin/people");
  expect(locked.status()).toBe(401);
  await page.getByLabel("Backup code").fill(backupCodes[0] ?? "");
  await page.getByRole("button", { name: "Continue" }).click();
  await page.waitForURL("**/admin/security");
  await expect(page.getByRole("cell", { name: "Done" }).first()).toBeVisible();
  await expect(page.getByText("Backup code used").first()).toBeVisible();
  await expectAccessible(page);

  await useAndRemovePasskey(page);
  await page.goto("/admin/verify", { waitUntil: "networkidle" });
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Enter a code",
  );
  await expectAccessible(page);

  await page.goto("/admin/security", { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Sign out everywhere" }).click();
  await page.getByRole("button", { name: "Yes, sign out everywhere" }).click();
  await page.waitForURL("**/admin/sign-in");
  const after = await page.request.get("/api/admin/people");
  expect(after.status()).toBe(401);
  await checkRevokedPasskey(page);
});
