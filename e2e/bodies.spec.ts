import { expect, test } from "@playwright/test";

const c4 = "body_01m9nvzyrnf25txmswqc4cgag2";
const c4Path = `/bodies/${c4}/clackamas-county-coordinating-committee-c4`;

test("a visitor browses from the home page to a body", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: "Browse places" }).click();
  await expect(
    page.getByRole("heading", { level: 1, name: "Places" }),
  ).toBeVisible();

  const table = page.getByRole("table", { name: "All places" });
  await expect(table.getByRole("rowheader")).toHaveCount(7);
  await table
    .getByRole("link", { name: "Clackamas County", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { level: 1, name: "Clackamas County" }),
  ).toBeVisible();

  const bodies = page.getByRole("table", { name: "Who meets here" });
  await expect(
    bodies.getByRole("row", { name: /C4 Metro Subcommittee/u }),
  ).toContainText("Clackamas County Coordinating Committee (C4)");
  await bodies
    .getByRole("link", { name: "Clackamas County Coordinating Committee (C4)" })
    .click();

  await expect(page).toHaveURL(c4Path);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    /Clackamas County\s+Clackamas County Coordinating Committee \(C4\)/u,
  );
  await expect(
    page.getByRole("heading", { level: 2, name: "Subcommittees" }),
  ).toBeVisible();
  await expect(
    page.getByText("It chose to follow the law in its own rules"),
  ).toBeVisible();
});

test("an acting body links the body whose members meet as it", async ({
  page,
}) => {
  await page.goto(
    "/bodies/body_01m9nvzyrnf25txmvpk6b1n0gw/urban-renewal-agency-board",
  );
  const basis = page.getByRole("list").filter({ hasText: "ORS 457.045(3)" });
  await basis.getByRole("link", { name: "City Council" }).click();
  await expect(
    page.getByRole("heading", { level: 1, name: /City Council/u }),
  ).toBeVisible();
});

for (const [label, path] of [
  ["missing", `/bodies/${c4}`],
  ["stale", `/bodies/${c4}/old-name`],
]) {
  test(`a ${label} slug redirects to the canonical URL`, async ({ page }) => {
    const response = await page.goto(path);
    expect(response?.status()).toBe(200);
    await expect(page).toHaveURL(c4Path);
  });
}

test("an unknown ID is a 404", async ({ page }) => {
  const response = await page.goto(
    "/bodies/body_00000000000000000000000000/nobody",
  );
  expect(response?.status()).toBe(404);
});

test("a body page says when its records were last verified", async ({
  page,
}) => {
  await page.goto(c4Path);
  await expect(
    page.getByText("Last checked against the official website"),
  ).toBeVisible();
});

test("the list of places can be narrowed by name", async ({ page }) => {
  await page.goto("/jurisdictions", { waitUntil: "networkidle" });
  await page.getByLabel("Name or area").fill("housing");
  await page.getByRole("button", { name: "Show" }).click();
  await expect(page).toHaveURL(/find=housing/u);
  const table = page.getByRole("table", { name: "Matching places" });
  await expect(table.getByRole("rowheader")).toHaveText([
    "Housing Authority of Clackamas County",
  ]);
  await expect(page.getByRole("status")).toContainText("Showing 1 of");
});
