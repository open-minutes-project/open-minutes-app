import { expect, test } from "@playwright/test";

const meetingPath =
  "/meetings/meeting_01m9nx1hnafqv8dves3c34zq0m/business-meeting-2026-12-03";

test("robots.txt keeps crawlers off private pages and names the sitemap", async ({
  request,
}) => {
  const text = await (await request.get("/robots.txt")).text();
  expect(text).toContain("Disallow: /admin");
  expect(text).toMatch(/^Sitemap: https?:\/\/\S+\/sitemap\.xml$/mu);
});

test("the sitemap index leads to every meeting page", async ({ request }) => {
  const index = await (await request.get("/sitemap.xml")).text();
  expect(index).toContain("<sitemapindex");
  const sitemaps = [
    ...index.matchAll(/<loc>[^<]*(\/sitemaps\/[^<]+)<\/loc>/gu),
  ];
  const bodies = await Promise.all(
    sitemaps.map(async ([, path]) => (await request.get(path!)).text()),
  );
  const all = bodies.join("\n");
  expect(all).toContain(`${meetingPath}</loc>`);
  expect(all).toContain("/bodies/body_01m9nvzyrnf25txmtaj79548ze/");
  expect((await request.get("/sitemaps/meetings-99.xml")).status()).toBe(404);
});

test("a meeting page describes itself for search and link previews", async ({
  page,
}) => {
  await page.goto(meetingPath);
  const meta = (selector: string) =>
    page.locator(`meta[${selector}]`).getAttribute("content");
  expect(await meta('name="description"')).toMatch(
    /of the Board of County Commissioners, .+, Business Meeting, December 3, 2026/u,
  );
  // The page's own title; og:site_name carries the site's name.
  expect(await page.title()).toBe(
    `${await meta('property="og:title"')} | Open Minutes Project`,
  );
  expect(await meta('property="og:url"')).toMatch(
    new RegExp(`${meetingPath}$`, "u"),
  );
  expect(await meta('property="og:image"')).toMatch(/\/og-image\.png$/u);

  const data = JSON.parse(
    (await page.locator('script[type="application/ld+json"]').textContent()) ??
      "{}",
  );
  expect(data).toMatchObject({
    "@type": "Event",
    startDate: expect.stringMatching(/^2026-12-0[34]T/u),
    organizer: expect.arrayContaining([
      expect.objectContaining({ "@type": "GovernmentOrganization" }),
    ]),
  });
});

test("a cancelled meeting's link preview says so first", async ({ page }) => {
  await page.goto("/meetings/meeting_01mayvkdtffqxbr6twtqj0dx42");
  const title = (await page.title()).replace(" | Open Minutes Project", "");
  await expect(page.locator('meta[property="og:title"]')).toHaveAttribute(
    "content",
    `Cancelled: ${title}`,
  );
  await expect(page.locator('meta[property="og:description"]')).toHaveAttribute(
    "content",
    /^Cancelled\. /u,
  );
});

test("a shared search keeps its words and filters", async ({ page }) => {
  await page.goto("/search?q=water+rates&from=2026-01-01&utm_source=x");
  await expect(page.locator('meta[property="og:url"]')).toHaveAttribute(
    "content",
    "https://openminutesproject.org/search?q=water+rates&from=2026-01-01",
  );
});

test("the public body directory has its own search description", async ({
  page,
}) => {
  await page.goto("/find?show=bodies");
  const description = await page
    .locator('meta[name="description"]')
    .getAttribute("content");
  expect(description).toMatch(/Browse every public body/u);
  expect(await page.title()).toBe("Public bodies | Open Minutes Project");
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
    "href",
    "https://openminutesproject.org/find?show=bodies",
  );
});

test("private pages ask not to be indexed", async ({ request }) => {
  const response = await request.get("/sign-in");
  expect(response.headers()["x-robots-tag"]).toBe("noindex");
});
