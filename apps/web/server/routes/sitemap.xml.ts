import { countSitemapMeetingPages } from "@pma/db";
import { buildSitemapIndex } from "@pma/feeds";

/**
 * The sitemap index `robots.txt` names: the directory of places, bodies and
 * people, then meetings a page at a time (`server/routes/sitemaps/`).
 * @param event The current request.
 * @returns The index, as XML.
 */
export default defineEventHandler(async (event) => {
  const origin = siteOrigin(event);
  const pages = await countSitemapMeetingPages(useDb(event));
  setResponseHeaders(event, {
    "content-type": "application/xml; charset=utf-8",
    "cache-control": "public, max-age=3600",
  });
  return buildSitemapIndex([
    { loc: `${origin}/sitemaps/directory.xml` },
    ...Array.from({ length: pages }, (_, i) => ({
      loc: `${origin}/sitemaps/meetings-${i + 1}.xml`,
    })),
  ]);
});
