import { expect, test } from "@playwright/test";

const council = "/bodies/body_01m9nvzyrnf25txmv53yycr8b6/city-council";
const yellow = "rgb(255, 213, 46)";

test("a body's meetings mark only the exceptions, in words", async ({
  page,
}) => {
  await page.goto(`${council}?year=2026`);
  const past = page.getByRole("table", { name: /Past meetings in 2026/u });
  await expect(past).toContainText("Held unless marked.");
  await expect(
    past.getByRole("row", { name: /November 3, 2026/u }),
  ).toContainText("Not confirmed as held");
  await expect(
    past.getByRole("row", { name: /October 6, 2026/u }),
  ).toContainText("Cancelled");
  await expect(
    past.getByRole("row", { name: /December 1, 2026/u }).locator(".tag"),
  ).toHaveCount(0);
});

test("choosing a year goes to its meetings without focusing the table", async ({
  page,
}) => {
  await page.goto(council, { waitUntil: "networkidle" });
  await page.getByRole("link", { name: /^2025/u }).click();
  await expect(page).toHaveURL(/year=2025#past-meetings$/u);
  const table = page.getByRole("region", { name: "Past meetings in 2025" });
  await expect(table).toBeVisible();
  await expect(table).not.toBeFocused();
});

for (const colorScheme of ["light", "dark"] as const) {
  test(`a table reached by keyboard shows the yellow ring in ${colorScheme}`, async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme });
    await page.goto(`${council}?year=2026`);
    const table = page.getByRole("region", { name: "Past meetings in 2026" });
    await page.getByRole("link", { name: /^2025/u }).focus();
    await page.keyboard.press("Tab");
    await expect(table).toBeFocused();
    await expect(table).toHaveCSS("box-shadow", `${yellow} 0px 0px 0px 5px`);
  });
}
