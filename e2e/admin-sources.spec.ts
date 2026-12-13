import { expect, test, type Page } from "@playwright/test";

import { expectAccessible, signInAsAdmin } from "./admin-helpers.ts";

/**
 * Fills the add-source form for the example plugin, with a settings mistake.
 * @param page The page, on the form.
 * @param name The source's name.
 * @returns Nothing.
 */
async function fillNewSource(page: Page, name: string): Promise<void> {
  await page.getByLabel("Name").fill(name);
  await page.getByLabel("Plugin").selectOption("example");
  await page
    .getByLabel("Settings", { exact: true })
    .fill('{ "baseUrl": "https://example.org/" }');
  await page.getByRole("button", { name: "Add a body" }).click();
  await page.getByLabel("Scheme").fill("example:body");
  await page.getByLabel("Value").fill("c4");
  await page
    .getByLabel("Body", { exact: true })
    .selectOption({ label: "Clackamas County Coordinating Committee (C4)" });
}

test("the admin adds a source, fixes its settings and imports it", async ({
  page,
}) => {
  test.setTimeout(90_000);
  await signInAsAdmin(page, "/admin/sources");
  await expect(
    page.getByRole("heading", { level: 1, name: "Sources" }),
  ).toBeVisible();
  await expectAccessible(page);

  await page.getByRole("link", { name: "Add a source" }).click();
  await expect(
    page.getByRole("heading", { level: 1, name: "Add a source" }),
  ).toBeVisible();
  await expectAccessible(page);

  const name = `E2E source ${Date.now()}`;
  await fillNewSource(page, name);
  await page.getByRole("button", { name: "Add source" }).click();

  // The plugin's configSchema rejects the trailing slash.
  await expect(page.getByRole("alert")).toContainText(
    "Settings: baseUrl: no trailing slash",
  );

  await page
    .getByLabel("Settings", { exact: true })
    .fill('{ "baseUrl": "https://example.org" }');
  await page.getByRole("button", { name: "Add source" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText(name);
  await expect(page.getByText("This source hasn't run yet.")).toBeVisible();
  await expectAccessible(page);

  await page.getByRole("button", { name: "Import now" }).click();
  await expect(page.getByRole("status").first()).toContainText("Import queued");

  await page.getByRole("link", { name: "Sources", exact: true }).click();
  const row = page.getByRole("row", { name: new RegExp(name, "u") });
  await expect(row).toContainText("example");
  await expect(row).toContainText(
    "Clackamas County Coordinating Committee (C4)",
  );
  await expect(row).toContainText("Never");
});

test("admin source APIs refuse visitors", async ({ request }) => {
  expect((await request.get("/api/admin/sources")).status()).toBe(401);
  expect((await request.get("/api/admin/plugins")).status()).toBe(401);
  const created = await request.post("/api/admin/sources", { data: {} });
  expect(created.status()).toBe(401);
});
