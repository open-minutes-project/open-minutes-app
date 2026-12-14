import { expect, test } from "@playwright/test";

const bcc = "body_01m9nvzyrnf25txmsjrdjbrec4";

test("a body's coverage shows which records each meeting is missing", async ({
  page,
}) => {
  await page.goto(`/bodies/${bcc}/board-of-county-commissioners`);
  await page
    .getByRole("link", { name: "See which meetings are missing records" })
    .click();
  await expect(page).toHaveURL(`/bodies/${bcc}/coverage`);
  await expect(
    page.getByRole("heading", { level: 1, name: /Missing records/u }),
  ).toBeVisible();

  const summary = page.getByRole("table", {
    name: "Found and missing, by record",
  });
  await expect(
    summary.getByRole("row", { name: /^Agenda(?! packet)/u }),
  ).toContainText("100%");
  await expect(
    summary.getByRole("row", { name: /^Agenda packet/u }),
  ).toContainText("0%");

  const meetings = page.getByRole("table", { name: "Records by meeting" });
  const row = meetings.getByRole("row", { name: /December 3, 2026/u });
  // Agenda, packet, minutes, recording.
  await expect(row.getByRole("cell").nth(1)).toHaveText(/Found/u);
  await expect(row.getByRole("cell").nth(2)).toHaveText(/Missing/u);
  await expect(page.getByRole("link", { name: "ORS 192.650" })).toBeVisible();
});

test("an unknown body's coverage is a 404", async ({ page }) => {
  const response = await page.goto(
    "/bodies/body_00000000000000000000000000/coverage",
  );
  expect(response?.status()).toBe(404);
});
