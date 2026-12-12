import { listFeedNews } from "@pma/db";
import { buildNewsFeed } from "@pma/feeds";

/**
 * What's new for a body as an RSS feed: meetings as they're announced, and
 * agendas, packets, minutes and recordings as they're found.
 * @param event The current request; `id` is a body TypeID.
 * @returns The feed.
 */
export default defineEventHandler(async (event) => {
  const body = await requireFeedBody(event);
  const news = await listFeedNews(useDb(event), body.id);
  const { origin } = getRequestURL(event);
  setResponseHeaders(event, {
    "content-type": "application/rss+xml; charset=utf-8",
    "cache-control": "public, max-age=900",
  });
  return buildNewsFeed(news, {
    title: `${body.name}, ${body.jurisdiction.name}`,
    description: `New meetings and records of ${body.name}.`,
    link: `${origin}${bodyPath(body)}`,
    self: `${origin}${feedPaths(body.id).news}`,
    meetingUrl: absoluteMeetingUrl(event),
  });
});
