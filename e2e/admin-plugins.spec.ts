// cspell:ignore ILCS
import { expect, test } from "@playwright/test";

import { expectAccessible, signInAsAdmin } from "./admin-helpers.ts";

test("the admin finds plugins and the editor", async ({ page }) => {
  test.setTimeout(60_000);
  await signInAsAdmin(page, "/admin/plugins");
  await expect(
    page.getByRole("heading", { level: 1, name: "Plugins" }),
  ).toBeVisible();
  await expect(page.getByRole("row", { name: /boardbook/u })).toContainText(
    "Repository version",
  );
  await expectAccessible(page);

  await page.getByRole("link", { name: "example", exact: true }).click();
  await expect(
    page.getByRole("heading", { level: 1, name: "Plugin example" }),
  ).toBeVisible();
  await expect(page.getByText("Imports run the repository's")).toBeVisible();
  await expectAccessible(page);

  await page
    .getByRole("navigation", { name: "Breadcrumb" })
    .getByRole("link", { name: "Plugins", exact: true })
    .click();
  await page.getByRole("link", { name: "Write a plugin" }).click();
  await expect(
    page.getByRole("heading", { level: 1, name: "Write a plugin" }),
  ).toBeVisible();
  await page.getByLabel("Plugin ID").fill("e2e-town");
  await expect(page.getByLabel("Code", { exact: true })).toHaveValue(
    /const PLUGIN_ID = "e2e-town";/u,
  );
  await expectAccessible(page);

  // Saving loads the code in a sandbox, which needs the ingest Worker; the
  // e2e server runs the web app alone, so the editor says what went wrong.
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(page.getByRole("alert")).toBeVisible();
});

test("admin plugin APIs refuse visitors", async ({ request }) => {
  expect((await request.get("/api/admin/plugins/example")).status()).toBe(401);
  const saved = await request.post("/api/admin/plugins/example/versions", {
    data: { code: "export default {}" },
  });
  expect(saved.status()).toBe(401);
});

test("the admin sees recording channels and title rules", async ({ page }) => {
  test.setTimeout(60_000);
  await signInAsAdmin(page, "/admin/recordings");
  await expect(page.getByRole("row", { name: /School Board/u })).toContainText(
    "UCzbqv6ZzSAwdI9zaydC1NuQ",
  );
  await expectAccessible(page);

  await page.goto(
    "/admin/sources/source_01m9p2hwsne5tapcn1z89ns28e?tab=bodies",
  );
  await expect(page.getByLabel("Title contains")).toHaveValue(
    "Budget Committee",
  );
  await expect(page.getByLabel("Then")).toHaveValue("");
  await expectAccessible(page);
});

test("the admin fills in a place by hand", async ({ page }) => {
  test.setTimeout(60_000);
  await signInAsAdmin(page, "/admin/jurisdictions/new");
  await page.getByLabel("State").selectOption({ label: "Illinois" });
  await expect(page.getByLabel("Time zone")).toHaveValue("America/Chicago");
  await page.getByLabel("Name", { exact: true }).fill("City of Springfield");
  await expect(page.getByText("Open Meetings Act (5 ILCS 120)")).toBeVisible();
  await expect(
    page.getByText("ocd-division/country:us/state:il/place:springfield"),
  ).toBeVisible();
  // Saving here would add a jurisdiction the public specs don't expect, so
  // this checks the server's refusal; jurisdictions.test.ts covers saving.
  await page.getByRole("button", { name: "Add the place" }).click();
  await expect(page.getByRole("alert")).toContainText("Pick at least one body");
  await page.getByRole("button", { name: "Add a body by hand" }).click();
  await expect(page.getByLabel("Governing body")).toBeChecked();
  await expectAccessible(page);
});
