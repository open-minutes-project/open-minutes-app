/** Accounts without an email address (ADR 0026), from creating to leaving. */
import { expect, test, type Page } from "@playwright/test";

import { expectAccessible } from "./admin-helpers.ts";
import { addAuthenticator } from "./passkey-helpers.ts";
import { signInByLink } from "./reader-helpers.ts";

/** A page that takes a sign-in, to come back to. */
const form = "/request-tracking?census=186236";

let visitors = 0;

test.beforeEach(async ({ page }) => {
  // The site allows five new accounts an hour from one address.
  const ip = `198.51.100.${(process.pid + ++visitors) % 250}`;
  await page.setExtraHTTPHeaders({ "cf-connecting-ip": ip });
});

const shownCode = async (page: Page) =>
  (await page.getByTestId("recovery-code").textContent())?.trim() ?? "";

/**
 * Opens a page once its scripts are ready.
 * @param page The page.
 * @param path The address.
 * @returns Nothing.
 */
async function open(page: Page, path: string): Promise<void> {
  await page.goto(path, { waitUntil: "networkidle" });
}

/**
 * Saves the code on show by retyping its end.
 * @param page The page.
 * @returns The code.
 */
async function saveCode(page: Page): Promise<string> {
  const code = await shownCode(page);
  expect(code).toMatch(/^(?:[0-9A-Z]{5}-){4}[0-9A-Z]{5}$/u);
  const last = page.getByLabel("Last five characters");
  await last.fill("wrong");
  await page.getByRole("button", { name: "I saved my code" }).click();
  await expect(page.getByText("That doesn't match")).toBeVisible();
  await last.fill(code.slice(-5).toLowerCase());
  await page.getByRole("button", { name: "I saved my code" }).click();
  return code;
}

/**
 * Signs in with a recovery code.
 * @param page The page.
 * @param code The code.
 * @returns Nothing; the page may show an error instead.
 */
async function useCode(page: Page, code: string): Promise<void> {
  await open(page, "/sign-in/recovery");
  await page.getByLabel("Recovery code").fill(code);
  await page.getByRole("button", { name: "Sign in" }).click();
}

const signOut = (page: Page) =>
  page.getByRole("button", { name: "Sign out", exact: true }).click();

const createWithPasskey = (page: Page) =>
  page
    .getByRole("button", { name: "Create an account with a passkey" })
    .click();

test("someone creates an account with a passkey, then signs in both ways", async ({
  page,
}) => {
  await addAuthenticator(page);
  await open(page, `/sign-in?next=${encodeURIComponent(form)}`);
  await page.getByRole("link", { name: "Create an account" }).click();
  await expect(page.getByText("We can't restore a lost account")).toBeVisible();
  await createWithPasskey(page);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Your account is ready",
  );
  await expectAccessible(page);
  const code = await saveCode(page);
  await expect(page).toHaveURL(form);

  await open(page, "/account");
  const name = page.getByText(/Signed in as [A-Z][a-z]+ [A-Z][a-z]+ \d{4}/u);
  await expect(name).toBeVisible();
  const shown = await name.textContent();
  await expect(page.getByText("You saved a recovery code on")).toBeVisible();
  await expect(page.getByRole("main")).not.toContainText(
    /placeholder|email you/iu,
  );
  await expectAccessible(page);

  await signOut(page);
  await open(page, "/sign-in");
  await page.getByRole("button", { name: "Sign in with a passkey" }).click();
  await expect(page).toHaveURL(/\/account$/u);
  expect(await name.textContent()).toBe(shown);
  await signOut(page);
  await useCode(page, code.replaceAll("-", " ").toLowerCase());
  await expect(page).toHaveURL(/\/account$/u);
  expect(await name.textContent()).toBe(shown);
});

test("closing the passkey prompt creates nothing, and trying again works", async ({
  page,
}) => {
  const authenticator = await addAuthenticator(page);
  await authenticator.setPasses(false);
  await open(page, "/sign-in/create");
  await createWithPasskey(page);
  await expect(page.getByRole("alert")).toContainText("No account was created");
  const viewer = await page.request.get("/api/viewer");
  expect(await viewer.json()).toMatchObject({ role: "public" });
  await authenticator.setPasses(true);
  await createWithPasskey(page);
  await page.getByRole("button", { name: "Skip for now" }).click();
  await expect(page).toHaveURL(/\/account$/u);
  await expect(page.getByText("You have no saved recovery code")).toBeVisible();

  // The only way in can't be removed.
  await page.getByRole("button", { name: "Remove Passkey" }).click();
  await page.getByRole("button", { name: "Confirm removal" }).click();
  await expect(page.getByRole("alert")).toContainText("only way in");
});

test("someone without a passkey uses only a code, and replaces it", async ({
  page,
}) => {
  await open(page, "/sign-in/create");
  await page
    .getByRole("button", { name: "Create an account with a code" })
    .click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "One more step",
  );
  await expect(page.getByRole("button", { name: "Skip" })).toHaveCount(0);
  const old = await saveCode(page);
  await expect(page).toHaveURL(/\/account$/u);
  await page.waitForLoadState("networkidle");

  await page.getByRole("button", { name: "Make a new recovery code" }).click();
  await page.getByRole("button", { name: "Replace my code" }).click();
  const code = await saveCode(page);
  await expect(page.getByText("Recovery code saved.")).toBeVisible();
  expect(code).not.toBe(old);

  await page.getByRole("button", { name: "Sign out everywhere" }).click();
  await expect(page).toHaveURL((url) => url.pathname === "/");
  await useCode(page, old);
  await expect(page.getByText("That code doesn't work")).toBeVisible();
  await useCode(page, code);
  await expect(page).toHaveURL(/\/account$/u);
});

test("someone with an email account moves off it", async ({ page }) => {
  const address = `e2e-leaving-${Date.now()}@example.org`;
  await addAuthenticator(page);
  await signInByLink(page, address);
  await page.waitForLoadState("networkidle");
  await expect(page.getByText(`Signed in as ${address}`)).toBeVisible();
  await page.getByLabel("Passkey name").fill("My laptop");
  await page.getByRole("button", { name: "Add passkey" }).click();
  await expect(page.getByText("Passkey added.")).toBeVisible();
  await page.getByRole("button", { name: "Make a new recovery code" }).click();
  await saveCode(page);
  await page.getByRole("button", { name: "Remove my email address" }).click();
  await page.getByRole("button", { name: "Remove it" }).click();
  await expect(page.getByText("Your email address is removed.")).toBeVisible();
  await expect(page.getByRole("main")).not.toContainText(address);

  await signOut(page);
  await open(page, "/sign-in");
  await page.getByRole("button", { name: "Sign in with a passkey" }).click();
  await expect(page.getByText(/Signed in as [A-Z]/u)).toBeVisible();
});

test("an old sign-in must be renewed before changing how to sign in", async ({
  page,
}) => {
  await signInByLink(page, `e2e-stale-${Date.now()}@example.org`);
  await page.waitForLoadState("networkidle");
  await page.route("**/api/auth/recovery-code/create", (route) =>
    route.fulfill({ status: 403, json: { code: "FRESH_SIGN_IN_NEEDED" } }),
  );
  await page.getByRole("button", { name: "Make a new recovery code" }).click();
  await expect(page.getByText("Sign in again to continue")).toBeVisible();
  await expect(page).toHaveURL(/next=\/account/u);
});

test("the bot check's answer goes with the sign-up", async ({ page }) => {
  await page.route("**/api/sign-in-options", (route) =>
    route.fulfill({ json: { signUpsOpen: true, siteKey: "test-key" } }),
  );
  await page.route("https://challenges.cloudflare.com/**", (route) =>
    route.fulfill({
      contentType: "text/javascript",
      body: `window.turnstile = {
        render(box, options) {
          box.textContent = "Checked " + options.sitekey;
          options.callback("passed");
          return "widget";
        },
        reset() {},
        remove() {},
      };`,
    }),
  );
  // Only in-app navigation asks for the options in the browser.
  await open(page, "/sign-in");
  await page.getByRole("link", { name: "Create an account" }).click();
  await expect(page.getByText("Checked test-key")).toBeVisible();
  const asked = page.waitForRequest("**/api/sign-up-ticket");
  await page
    .getByRole("button", { name: "Create an account with a code" })
    .click();
  expect((await asked).postDataJSON()).toEqual({ turnstile: "passed" });
  await expect(page.getByTestId("recovery-code")).toBeVisible();
});
