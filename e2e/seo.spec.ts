import { expect, test } from "@playwright/test";

const meetingPath =
  "/meetings/meeting_01m9nx1hnafqv8dves3c34zq0m/business-meeting-2026-12-03";

test("robots.txt keeps crawlers off private pages and names the sitemap", async ({
  request,
}) => {
  const text = await (await request.get("/robots.txt")).text();
  const lines = text.split("\n");
  expect(lines).toContain("User-agent: *");
  expect(lines).toContain("Allow: /v1/");
  for (const path of [
    "/account",
    "/admin",
    "/api/",
    "/favorites",
    "/mcp",
    "/review",
    "/saved",
    "/searches",
    "/sign-in",
    "/subscriptions",
    "/*/suggest",
    "/request-tracking",
    "/report",
  ])
    expect(lines).toContain("Disallow: " + path);
  expect(text).not.toMatch(/^Disallow: \/v1/mu);
  expect(text).toMatch(/^Sitemap: https?:\/\/\S+\/sitemap\.xml$/mu);
});

test("the public API is discoverable while admin tools still require authentication", async ({
  page,
  request,
}) => {
  await page.goto("/");
  await expect(
    page
      .getByRole("navigation", { name: "Footer" })
      .getByRole("link", { name: "Public API documentation" }),
  ).toHaveAttribute("href", "/api-docs");
  const docs = await request.get("/v1/");
  expect(docs.status()).toBe(200);
  expect(docs.headers()["content-type"]).toContain("text/markdown");
  expect((await request.get("/v1/bodies")).status()).toBe(200);
  expect((await request.get("/api/admin/overview")).status()).toBe(401);
  expect((await request.post("/mcp")).status()).toBe(401);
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

test("the public research guide links to live pages and a usable citation format", async ({
  request,
}) => {
  const guide = await request.get("/llms.txt");
  expect(guide.status()).toBe(200);
  expect(guide.headers()["content-type"]).toContain("text/plain");
  const text = await guide.text();
  expect(text).toContain(
    "[Public API documentation](https://openminutesproject.org/v1/)",
  );
  const links = [...text.matchAll(/\]\((https?:\/\/[^)]+)\)/gu)];
  expect(links.length).toBeGreaterThanOrEqual(5);
  await Promise.all(
    links.map(async ([, href]) => {
      const url = new URL(href!);
      expect(url.origin).toBe("https://openminutesproject.org");
      const response = await request.get(url.pathname + url.search);
      expect(response.status()).toBe(200);
      if (url.searchParams.has("q")) {
        expect(await response.text()).toContain("Business Meeting");
      }
    }),
  );

  // Fill in the template from the policy session in fixtures/reading.sql.
  const artifact = "artifact_01ma30ev37eh0tktdtpq7e79wr";
  const citation = text
    .match(/\[passage\]\(([^)]+)\)/u)![1]!
    .replace("{meeting URL}", "/meetings/meeting_01ma30ev2vft7tde4b9kb6kaac")
    .replaceAll("{artifact ID}", artifact)
    .replace("{start in milliseconds}", "70000");
  const [path, anchor] = citation.split("#");
  const meeting = await request.get(path!);
  expect(await meeting.text()).toContain(`id="${anchor}"`);
});
