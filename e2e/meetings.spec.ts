import { expect, test } from "@playwright/test";

const meetingPath =
  "/meetings/meeting_01m9nx1hnafqv8dves3c34zq0m/business-meeting-2026-12-03";

test("a body page lists its meetings and links to them", async ({ page }) => {
  await page.goto(
    "/bodies/body_01m9nvzyrnf25txmtaj79548ze/housing-authority-board-of-commissioners",
  );
  const past = page.getByRole("table", { name: "Past meetings" });
  const row = past.getByRole("row", { name: /December 3, 2026/u });
  await expect(row).toContainText("Business Meeting");
  await expect(row).toContainText("Held");
  await expect(row).toContainText("Agenda, Minutes, Video");
  await row.getByRole("link", { name: "December 3, 2026" }).click();
  await expect(page).toHaveURL(meetingPath);
});

test("a meeting page shows its time, bodies, records and agenda", async ({
  page,
}) => {
  await page.goto(meetingPath);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    /Board of County Commissioners\s+Business Meeting, December 3, 2026/u,
  );
  // Stored in UTC (18:00), shown in the meeting's own time zone.
  await expect(
    page.getByText(/^Thursday, December 3, 2026 at 10:00\sAM PST$/u),
  ).toBeVisible();

  const joint = page
    .getByRole("list")
    .filter({ hasText: "(Water Environment Services)" })
    .first();
  await expect(joint.getByRole("link")).toHaveText([
    "Board of County Commissioners",
    "Housing Authority Board of Commissioners",
    "WES Board of Directors",
  ]);

  const records = page.getByRole("table", { name: "Records" });
  await expect(
    records.getByRole("link", { name: /Draft minutes/u }),
  ).toHaveAttribute("href", /#minutes$/u);
  await expect(records.getByRole("link", { name: /Video/u })).toHaveAttribute(
    "href",
    "https://youtu.be/WihTFpJ9XLA",
  );

  const item = page
    .locator("[id^=agenda_item_]")
    .filter({
      hasText: "III.A",
    })
    .last();
  await expect(item).toContainText("Matter: Zone change, File No. Z0155-26");
  await expect(
    item.getByRole("link", {
      name: /Z0155-26\.pdf \(PDF, docs\.clackamas\.us\)/u,
    }),
  ).toBeVisible();
});

test.describe("in a British English browser", () => {
  test.use({ locale: "en-GB" });

  test("dates follow the visitor's locale", async ({ page }) => {
    await page.goto(meetingPath);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(
      /Business Meeting, 3 December 2026/u,
    );
    // A 24-hour clock, still in the meeting's own time zone.
    await expect(
      page.getByText("Thursday, 3 December 2026 at 10:00 GMT-8"),
    ).toBeVisible();
  });
});

test("an agenda item can be linked by its ID", async ({ page }) => {
  await page.goto(meetingPath);
  const id = await page
    .locator("[id^=agenda_item_]")
    .filter({ hasText: "HACC #1 #12301 IGA Amendment" })
    .last()
    .getAttribute("id");
  await page.goto(`${meetingPath}#${id}`);
  await expect(page.locator(`#${id}`)).toContainText("II.A");
});

test("a version without a saved copy has no copy page", async ({ request }) => {
  const missing = await request.get(
    "/documents/artifact_version_01m9nx1hnafqv8dves3c34zq0m",
  );
  expect(missing.status()).toBe(404);
  const malformed = await request.get("/documents/not-an-id");
  expect(malformed.status()).toBe(404);
});
