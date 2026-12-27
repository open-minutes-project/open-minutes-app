/**
 * Paths crawlers should skip: people's own pages, sign-in, forms and admin.
 * They are also marked `noindex` (`routeRules` in `nuxt.config.ts`) in case a
 * crawler arrives anyway.
 */
const disallowed = [
  "/account",
  "/admin",
  "/api/",
  "/review",
  "/sign-in",
  "/subscriptions",
  "/*/suggest",
  "/request-tracking",
  "/report",
];

/**
 * robots.txt: everything public may be crawled, and the sitemap says where it
 * all is. Served by the Worker so the sitemap's URL follows `siteUrl`.
 * @param event The current request.
 * @returns The file's text.
 */
export default defineEventHandler((event) => {
  setResponseHeaders(event, {
    "content-type": "text/plain; charset=utf-8",
    "cache-control": "public, max-age=3600",
  });
  return [
    "User-agent: *",
    ...disallowed.map((path) => `Disallow: ${path}`),
    "",
    `Sitemap: ${siteOrigin(event)}/sitemap.xml`,
    "",
  ].join("\n");
});
