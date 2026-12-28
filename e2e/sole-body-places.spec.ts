import { expect, test } from "@playwright/test";

import { emailSignUpsOpen } from "../apps/web/shared/utils/email-sign-ups.ts";

const schoolBoard = "body_01m9nvzyrnf25txmvrys5agerp";
const schoolBoardPath = `/bodies/${schoolBoard}/school-board`;
const schoolDistrict = "jurisdiction_01m9nvzyrnf25txmsddt6hycpa";
const schoolDistrictPath = `/jurisdictions/${schoolDistrict}/north-clackamas-school-district`;

test("a sole-body place leads with the place name and keeps its body name", async ({
  page,
}) => {
  await page.goto("/find?show=bodies&q=North+Clackamas+School+District");
  const table = page.getByRole("table", { name: "Matching public bodies" });
  const row = table.getByRole("row", {
    name: /North Clackamas School District\s+School Board/u,
  });
  const nameCell = row.getByRole("rowheader");
  await expect(
    nameCell.getByRole("link", {
      name: "North Clackamas School District",
      exact: true,
    }),
  ).toHaveAttribute("href", schoolBoardPath);
  await expect(nameCell).toContainText("School Board");

  const placeCell = row.getByRole("cell", {
    name: "North Clackamas School District",
    exact: true,
  });
  await expect(placeCell.getByRole("link")).toHaveAttribute(
    "href",
    schoolDistrictPath,
  );
});

test("a sole-body page leads with its place and keeps the official body name", async ({
  page,
}) => {
  await page.goto(schoolBoardPath);
  await expect(page).toHaveURL(schoolBoardPath);
  await expect(page).toHaveTitle(
    "North Clackamas School District | Open Minutes Project",
  );

  const crumbs = page.getByRole("navigation", { name: "Breadcrumb" });
  await expect(crumbs.getByRole("link")).toHaveText(["Home", "Bodies"]);
  await expect(crumbs.locator('[aria-current="page"]')).toHaveText(
    "North Clackamas School District",
  );
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    /School Board\s+North Clackamas School District/u,
  );
  await expect(
    page.getByRole("main").getByRole("link", {
      name: "North Clackamas School District",
      exact: true,
    }),
  ).toHaveAttribute("href", schoolDistrictPath);
  await expect(
    page.getByRole("heading", {
      level: 2,
      name: "Follow North Clackamas School District",
    }),
  ).toBeVisible();
  await expect(
    page.getByText(
      /We'll email you when North Clackamas School District schedules/u,
    ),
  ).toHaveCount(emailSignUpsOpen ? 1 : 0);
});

test("a sole-body place keeps its place page and body listing", async ({
  page,
}) => {
  await page.goto(schoolDistrictPath);
  await expect(
    page.getByRole("heading", {
      level: 1,
      name: "North Clackamas School District",
    }),
  ).toBeVisible();
  const table = page.getByRole("table", { name: "Who meets here" });
  await expect(
    table.getByRole("rowheader").getByRole("link", { name: "School Board" }),
  ).toHaveAttribute("href", schoolBoardPath);
});
