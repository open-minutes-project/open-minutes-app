import { expect, test } from "@playwright/test";

test("a body page lists current members, linking to each person", async ({
  page,
}) => {
  await page.goto(
    "/bodies/body_01m9nvzyrnf25txmsjrdjbrec4/board-of-county-commissioners",
  );
  const members = page.getByRole("table", { name: "Current members" });
  await expect(members.getByRole("rowheader")).toHaveText([
    "Craig Roberts",
    "Diana Helm",
    "Paul Savas",
    "Martha Schrader",
    "Ben West",
  ]);
  await expect(
    members.getByRole("row", { name: /Craig Roberts/u }),
  ).toContainText("Chair");
  await members.getByRole("link", { name: "Craig Roberts" }).click();

  await expect(page).toHaveURL(
    "/people/person_01m9nxjx1re7grhsn2rqs12h3f/craig-roberts",
  );
  await expect(
    page.getByRole("heading", { level: 1, name: "Craig Roberts" }),
  ).toBeVisible();
  const seats = page.getByRole("table", { name: "Memberships" });
  await expect(
    seats.getByRole("row", { name: /Board of County Commissioners/u }),
  ).toContainText("Current");
});

test("a body with no known members shows no member table", async ({ page }) => {
  await page.goto("/bodies/body_01m9nvzyrnf25txmv53yycr8b6/city-council");
  await expect(
    page.getByRole("table", { name: "Current members" }),
  ).toHaveCount(0);
});
