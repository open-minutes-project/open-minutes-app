import { listSitemapDirectory, listSitemapMeetings } from "@pma/db";
import { buildSitemap, type SitemapUrl } from "@pma/feeds";

import { findPath } from "../../../shared/utils/find-query.ts";

/** The site's own pages that aren't records. */
const staticPaths = [
  "/",
  findPath(),
  findPath({ show: "bodies" }),
  findPath({ show: "places" }),
  "/privacy",
];

/**
 * One sitemap from the index (`/sitemap.xml`): `directory.xml` for the site's
 * pages, places, bodies and people, or `meetings-{n}.xml` for a page of
 * meetings.
 * @param event The current request; `name` is the file name.
 * @returns The sitemap, as XML; 404 for any other name.
 */
export default defineEventHandler(async (event) => {
  const name = getRouterParam(event, "name") ?? "";
  const origin = siteOrigin(event);
  const db = useDb(event);
  let urls: SitemapUrl[];
  const meetingsPage = /^meetings-([1-9]\d*)\.xml$/u.exec(name);
  if (name === "directory.xml") {
    const { jurisdictions, bodies, people } = await listSitemapDirectory(db);
    urls = [
      ...staticPaths.map((path) => ({ loc: `${origin}${path}` })),
      ...jurisdictions.map((j) => ({
        loc: `${origin}${jurisdictionPath(j)}`,
        lastmod: j.updatedAt,
      })),
      ...bodies.map((b) => ({
        loc: `${origin}${bodyPath(b)}`,
        lastmod: b.updatedAt,
      })),
      ...people.map((p) => ({
        loc: `${origin}${personPath(p)}`,
        lastmod: p.updatedAt,
      })),
    ];
  } else if (meetingsPage) {
    const meetings = await listSitemapMeetings(db, Number(meetingsPage[1]));
    if (meetings.length === 0) {
      throw createError({ statusCode: 404, statusMessage: "No such sitemap" });
    }
    urls = meetings.map((m) => ({
      loc: `${origin}${meetingPath(m)}`,
      lastmod: m.updatedAt,
    }));
  } else {
    throw createError({ statusCode: 404, statusMessage: "No such sitemap" });
  }
  setResponseHeaders(event, {
    "content-type": "application/xml; charset=utf-8",
    "cache-control": "public, max-age=3600",
  });
  return buildSitemap(urls);
});
