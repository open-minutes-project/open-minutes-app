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
    .getByRole("textbox", { name: "Settings", exact: true })
    .fill(
      '{ "baseUrl": "https://example.org/", "timeZone": "America/Los_Angeles" }',
    );
  await page.getByRole("button", { name: "Add a body" }).click();
  await page.getByLabel("Scheme").fill("example:body");
  await page.getByLabel("Value").fill("c4");
  await page
    .getByLabel("Body", { exact: true })
    .selectOption({ label: "Clackamas County Coordinating Committee (C4)" });
}

/**
 * Starts a backfill of the source's history, then pauses and cancels it.
 * @param page The page, on a source with no backfills.
 * @returns Nothing.
 */
async function backfillAndPause(page: Page): Promise<void> {
  const history = page.getByTestId("backfills");
  await expect(history).toContainText("No backfills yet.");
  await history.getByLabel("From").fill("2024-01-01");
  await history.getByLabel("To").fill("2024-12-31");
  await history.getByRole("button", { name: "Start backfill" }).click();
  await expect(history.getByRole("status")).toContainText("Backfill started");
  await expect(history).toContainText("Importing");
  await expect(
    history.getByRole("progressbar", { name: /Backfill progress/u }),
  ).toBeVisible();
  await expectAccessible(page);
  await history.getByRole("button", { name: "Pause" }).click();
  await expect(history).toContainText("Paused");
  await history.getByRole("button", { name: "Cancel backfill" }).click();
  await expect(history).toContainText("Cancelled");
  await expect(
    history.getByRole("button", { name: "Start backfill" }),
  ).toBeVisible();
}

/**
 * Checks the source's Bodies tab, then finds the source in the list.
 * @param page The page, on the new source.
 * @param name The source's name.
 * @returns Nothing.
 */
async function checkBodiesAndList(page: Page, name: string): Promise<void> {
  await page
    .getByTestId("source-tabs")
    .getByRole("link", { name: "Bodies and title rules" })
    .click();
  await expect(page.getByLabel("Value")).toHaveValue("c4");
  await expect(page.getByLabel("Days back")).toHaveCount(0);
  await expectAccessible(page);

  await page
    .getByRole("navigation", { name: "Breadcrumb" })
    .getByRole("link", { name: "Sources", exact: true })
    .click();
  await page.getByLabel("Name").fill(name);
  await page.getByRole("button", { name: "Apply filters" }).click();
  await expect(page.getByTestId("source-total")).toContainText(
    "1 source matches these filters",
  );
  const row = page.getByRole("row", { name: new RegExp(name, "u") });
  await expect(row).toContainText("example");
  await expect(row).toContainText("Clackamas County");
  await expect(row).toContainText("Never");
  await expectAccessible(page);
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
  const schedule = page.getByLabel("Enable imports and run on schedule");
  await expect(schedule).not.toBeChecked();
  await schedule.check();
  await fillNewSource(page, name);
  await page.getByRole("button", { name: "Add source" }).click();

  // The plugin's configSchema rejects the trailing slash.
  await expect(page.getByRole("alert")).toContainText(
    "Settings: baseUrl: no trailing slash",
  );

  await page
    .getByRole("textbox", { name: "Settings", exact: true })
    .fill(
      '{ "baseUrl": "https://example.org", "timeZone": "America/Los_Angeles" }',
    );
  await page.getByRole("button", { name: "Add source" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText(name);
  await expect(page.getByText("This source hasn't run yet.")).toBeVisible();
  await expectAccessible(page);

  await page.getByRole("button", { name: "Import now" }).click();
  await expect(page.getByRole("status").first()).toContainText("Import queued");

  await page
    .getByTestId("source-tabs")
    .getByRole("link", { name: "Backfills" })
    .click();
  await expect(page).toHaveURL(/tab=backfills/u);
  await backfillAndPause(page);

  await checkBodiesAndList(page, name);
});

test("admin source APIs refuse visitors", async ({ request }) => {
  expect((await request.get("/api/admin/sources")).status()).toBe(401);
  expect((await request.get("/api/admin/plugins")).status()).toBe(401);
  const created = await request.post("/api/admin/sources", { data: {} });
  expect(created.status()).toBe(401);
  const backfill = await request.post(
    "/api/admin/sources/source_01m9p2hwsne5tapcn1z89ns28e/backfills",
    { data: { from: "2020-01-01", to: "2020-12-31" } },
  );
  expect(backfill.status()).toBe(401);
});

test("an unmapped source can be saved off and cannot import", async ({
  page,
}) => {
  test.setTimeout(60_000);
  await signInAsAdmin(page, "/admin/sources");
  const data = {
    pluginId: "example",
    name: `Unmapped test ${Date.now()}`,
    config:
      '{"baseUrl":"https://example.org","timeZone":"America/Los_Angeles"}',
    enabled: true,
    lookbackDays: 30,
    lookaheadDays: 60,
    alertAfterRuns: 3,
    expectsMeetings: true,
    bodies: [],
    titleRules: [{ titleIncludes: "ignore", bodyId: "" }],
  };
  const rejected = await page.request.post("/api/admin/sources", { data });
  expect(rejected.status()).toBe(422);
  expect(await rejected.text()).toContain("Select a public body");
  const shadowed = await page.request.post("/api/admin/sources", {
    data: {
      ...data,
      titleRules: [
        { titleIncludes: "board", bodyId: "" },
        { titleIncludes: "School Board", bodyId: "body_ignored" },
      ],
    },
  });
  expect(shadowed.status()).toBe(422);
  expect(await shadowed.text()).toContain("hidden by an earlier rule");
  const saved = await page.request.post("/api/admin/sources", {
    data: { ...data, enabled: false },
  });
  expect(saved.status()).toBe(201);
  const { id } = (await saved.json()) as { id: string };
  const path = `/api/admin/sources/${id}`;
  expect((await page.request.post(path + "/import")).status()).toBe(409);
  expect(
    (
      await page.request.post(path + "/backfills", {
        data: { from: "2024-01-01", to: "2024-02-01" },
      })
    ).status(),
  ).toBe(409);
  await page.goto(`/admin/sources/${id}`);
  await expect(page.getByRole("button", { name: "Import now" })).toBeDisabled();
});

test("a stale settings form cannot resume a source or undo its body mappings", async ({
  page,
}) => {
  await signInAsAdmin(page, "/admin/sources");
  const data = {
    pluginId: "example",
    name: `Revision test ${Date.now()}`,
    config:
      '{"baseUrl":"https://example.org","timeZone":"America/Los_Angeles"}',
    enabled: true,
    lookbackDays: 30,
    lookaheadDays: 60,
    alertAfterRuns: 3,
    expectsMeetings: true,
    bodies: [
      {
        scheme: "example:body",
        value: "kept",
        bodyId: "body_01m9nvzyrnf25txmsjrdjbrec4",
      },
    ],
  };
  const created = await page.request.post("/api/admin/sources", { data });
  expect(created.status()).toBe(201);
  const { id } = (await created.json()) as { id: string };
  const path = `/api/admin/sources/${id}`;
  const headers = { "if-match": '"0"', "x-source-section": "settings" };
  const paused = await page.request.put(path, {
    headers,
    data: { ...data, enabled: false, bodies: [] },
  });
  expect(paused.status()).toBe(200);
  expect((await page.request.put(path, { headers, data })).status()).toBe(409);
  expect(await (await page.request.get(path)).json()).toMatchObject({
    editVersion: 1,
    enabled: false,
    bodies: [{ value: "kept" }],
  });
});
