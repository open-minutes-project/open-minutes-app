import { listFeedMeetings, slugify } from "@pma/db";
import { buildCalendar } from "@pma/feeds";

/** How far back the calendar reaches, so recent meetings stay visible. */
const pastDays = 180;

/**
 * A body's meetings as an iCalendar feed, for subscribing in a calendar app.
 * @param event The current request; `id` is a body TypeID.
 * @returns The calendar.
 */
export default defineEventHandler(async (event) => {
  const body = await requireFeedBody(event);
  const since = new Date(Date.now() - pastDays * 86_400_000).toISOString();
  const meetings = await listFeedMeetings(useDb(event), body.id, since);
  setResponseHeaders(event, {
    "content-type": "text/calendar; charset=utf-8",
    "content-disposition": `inline; filename="${slugify(body.name)}.ics"`,
    "cache-control": "public, max-age=900",
  });
  return buildCalendar(meetings, {
    name: `${body.name} meetings, ${body.jurisdiction.name}`,
    description: `Meetings of ${body.name}, ${body.jurisdiction.name}.`,
    host: new URL(siteOrigin(event)).hostname,
    meetingUrl: absoluteMeetingUrl(event),
  });
});
