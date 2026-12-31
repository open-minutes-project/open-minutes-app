/**
 * Keep internal APIs, admin tools, personal pages and forms out of crawls.
 * Authentication is enforced separately, even for clients ignoring these rules.
 */
const disallowed = [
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
    "Allow: /v1/",
    ...disallowed.map((path) => `Disallow: ${path}`),
    "",
    `Sitemap: ${siteOrigin(event)}/sitemap.xml`,
    "",
  ].join("\n");
});
