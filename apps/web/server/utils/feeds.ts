import { getBody, type BodyDetail } from "@pma/db";
import type { H3Event } from "h3";

/**
 * The body a feed route names, or a 404.
 * @param event The current request; `id` is a body TypeID.
 * @returns The body.
 */
export async function requireFeedBody(event: H3Event): Promise<BodyDetail> {
  const id = getRouterParam(event, "id") ?? "";
  const body = await getBody(useDb(event), id);
  if (!body) {
    throw createError({ statusCode: 404, statusMessage: "No such body" });
  }
  return body;
}

/**
 * The site's canonical origin, for links read outside the site. Feeds use it
 * whichever host served them, so subscribers see one set of links and UIDs.
 * @param event The current request.
 * @returns An origin such as `https://openminutesproject.org`.
 */
export function siteOrigin(event: H3Event): string {
  return new URL(useRuntimeConfig(event).public.siteUrl).origin;
}

/**
 * Builds absolute meeting links for feeds, which are read outside the site.
 * @param event The current request.
 * @returns A function from a meeting to its page's absolute URL.
 */
export function absoluteMeetingUrl(
  event: H3Event,
): (meeting: Parameters<typeof meetingPath>[0]) => string {
  const origin = siteOrigin(event);
  return (meeting) => `${origin}${meetingPath(meeting)}`;
}

/**
 * Feed paths for a body, linked from its page.
 * @param bodyId A body TypeID.
 * @returns The iCalendar and RSS paths.
 */
export function feedPaths(bodyId: string): { calendar: string; news: string } {
  return {
    calendar: `/bodies/${bodyId}/calendar.ics`,
    news: `/bodies/${bodyId}/feed.xml`,
  };
}
