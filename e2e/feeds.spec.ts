import { expect, test } from "@playwright/test";

const hacc = "body_01m9nvzyrnf25txmtaj79548ze";
const haccPath = `/bodies/${hacc}/housing-authority-board-of-commissioners`;

test("a body page links its calendar and news feeds", async ({ page }) => {
  await page.goto(haccPath);
  await expect(
    page.getByRole("heading", { level: 2, name: /^Follow /u }),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Subscribe to its meeting calendar" }),
  ).toHaveAttribute("href", /^webcal:\/\/.+\/calendar\.ics$/u);
  await expect(
    page.getByRole("link", { name: "download the calendar file" }),
  ).toHaveAttribute("href", `/bodies/${hacc}/calendar.ics`);
  await expect(page.locator('link[rel="alternate"][type="application/rss+xml"]')).toHaveAttribute(
    "href",
    `/bodies/${hacc}/feed.xml`,
  );
});

test("the calendar feed lists joint meetings in local time", async ({
  request,
}) => {
  const response = await request.get(`/bodies/${hacc}/calendar.ics`);
  expect(response.headers()["content-type"]).toContain("text/calendar");
  const text = await response.text();
  expect(text).toMatch(/^BEGIN:VCALENDAR\r\n/u);
  expect(text).toContain("BEGIN:VTIMEZONE\r\nTZID:America/Los_Angeles");
  expect(text).toContain(
    "SUMMARY:Business Meeting\\, Board of County Commissioners",
  );
});

test("the news feed is RSS with absolute links", async ({ request }) => {
  const response = await request.get(`/bodies/${hacc}/feed.xml`);
  expect(response.headers()["content-type"]).toContain("application/rss+xml");
  const xml = await response.text();
  expect(xml).toContain('<rss version="2.0"');
  expect(xml).toMatch(/<link>http[^<]+\/meetings\/meeting_/u);
});

test("an unknown body's feed is a 404", async ({ request }) => {
  const response = await request.get(
    "/bodies/body_00000000000000000000000000/calendar.ics",
  );
  expect(response.status()).toBe(404);
});
