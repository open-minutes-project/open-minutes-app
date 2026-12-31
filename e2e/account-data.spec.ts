/** Exporting and deleting an account (ADR 0027). */
import { readFile } from "node:fs/promises";

import { expect, test, type Page } from "@playwright/test";

import { expectAccessible, signInAsAdmin } from "./admin-helpers.ts";
import { addAuthenticator } from "./passkey-helpers.ts";
import { signInAsReader } from "./reader-helpers.ts";

const meetingId = "meeting_01m9nx1hnafqv8dves3c34zq0m";

/**
 * Creates an account with a passkey and saves its recovery code.
 * @param page The page, with an authenticator.
 * @returns The code.
 */
async function createAccount(page: Page): Promise<string> {
  await page.goto("/sign-in/create", { waitUntil: "networkidle" });
  await page
    .getByRole("button", { name: "Create an account with a passkey" })
    .click();
  const shown = await page.getByTestId("recovery-code").textContent();
  const code = shown?.trim() ?? "";
  await page.getByLabel("Last five characters").fill(code.slice(-5));
  await page.getByRole("button", { name: "I saved my code" }).click();
  await expect(page).toHaveURL(/\/account$/u);
  return code;
}

/**
 * Presses "Download my data" and reads the file.
 * @param page The page with the button.
 * @returns The file's name and contents.
 */
async function downloadData(page: Page) {
  const started = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download my data" }).click();
  const download = await started;
  const text = await readFile(await download.path(), "utf8");
  return {
    name: download.suggestedFilename(),
    text,
    file: JSON.parse(text) as Record<string, unknown>,
  };
}

test("someone downloads their data, deletes their account, and can't get back in", async ({
  page,
}) => {
  // The site allows five new accounts an hour from one address.
  const ip = `203.0.113.${process.pid % 250}`;
  await page.setExtraHTTPHeaders({ "cf-connecting-ip": ip });
  await addAuthenticator(page);
  const code = await createAccount(page);
  await page.request.post("/proposals/report", {
    form: { about: meetingId, note: "The video link is broken again." },
  });
  const session = await page.context().cookies();

  const { name, text, file } = await downloadData(page);
  expect(name).toMatch(/^open-minutes-account-\d{4}-\d\d-\d\d\.json$/u);
  expect(file).toMatchObject({
    account: { role: "reader" },
    passkeys: [{ name: expect.any(String) as string }],
    suggestionsAndReports: [
      { whatYouWrote: "The video link is broken again." },
    ],
  });
  expect(text).not.toContain(code);
  expect(text).not.toMatch(/placeholder|hash"|token"/iu);

  await page.getByRole("link", { name: "Delete my account" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Delete your account",
  );
  await expectAccessible(page);
  await page
    .getByRole("button", { name: "Delete my account for good" })
    .click();
  await expect(page).toHaveURL(/\/account\/deleted$/u);

  // The session, passkey and code are all gone.
  await page.context().addCookies(session);
  expect((await page.request.get("/api/account")).status()).toBe(401);
  await page.context().clearCookies();
  await page.goto("/sign-in", { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Sign in with a passkey" }).click();
  await expect(page.getByRole("alert")).toBeVisible();
  await page.goto("/sign-in/recovery", { waitUntil: "networkidle" });
  await page.getByLabel("Recovery code").fill(code);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByText("That code doesn't work")).toBeVisible();
});

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false });

  test("someone with an email address downloads and deletes", async ({
    page,
  }) => {
    const address = `e2e-delete-${Date.now()}@example.org`;
    await signInAsReader(page, address);
    await page.goto("/bodies/body_01m9nvzyrnf25txmv53yycr8b6/city-council");
    await page.getByRole("button", { name: "Add to favorites" }).click();
    await page.goto("/account");
    const { file } = await downloadData(page);
    expect(file).toMatchObject({
      account: { emailAddress: address },
      favorites: [{ name: "City Council" }],
    });
    await page.getByRole("link", { name: "Delete my account" }).click();
    await expect(page.getByText("your email address")).toBeVisible();
    await page
      .getByRole("button", { name: "Delete my account for good" })
      .click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(
      "Your account is deleted",
    );
    const viewer = await page.request.get("/api/viewer");
    expect(await viewer.json()).toMatchObject({ role: "public" });
  });
});

test("signed-out visitors are asked to sign in, and nothing is sent", async ({
  request,
}) => {
  for (const path of ["/account/export", "/account/delete"]) {
    // oxlint-disable-next-line no-await-in-loop
    const response = await request.post(path, { maxRedirects: 0 });
    expect(response.status()).toBe(303);
    expect(response.headers().location).toMatch(/^\/sign-in\?again=1&next=/u);
  }
});

test("an admin can download their data but not delete their account", async ({
  page,
}) => {
  await signInAsAdmin(page, "/admin");
  await page.goto("/account");
  await expect(
    page.getByText("Admin accounts can't be deleted here"),
  ).toBeVisible();
  const { file } = await downloadData(page);
  expect(file).toMatchObject({ account: { role: "admin" } });
  const refused = await page.request.post("/account/delete", {
    maxRedirects: 0,
  });
  expect(refused.headers().location).toBe("/account/delete");
  expect((await page.request.get("/api/account")).status()).toBe(200);
});
