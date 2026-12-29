import {
  getLatestMeeting,
  listBodyMeetings,
  listPastMeetingMonths,
  listPastMeetingsInMonth,
  parseTypeId,
} from "@pma/db";
import type { H3Event } from "h3";

/**
 * A body's upcoming meetings, its latest one, and one month of its past ones.
 * @param event The current request; `id` is a body TypeID. `?year=` and
 *   `?month=` pick the past meetings: by default the latest month with any,
 *   and for a year alone, that year's latest.
 * @returns Upcoming meetings soonest first; the latest meeting, whatever month
 *   is shown; the years, and the shown year's months, with counts; and that
 *   month's meetings latest first. Each meeting has its path.
 */
export async function bodySchedule(event: H3Event) {
  const id = getRouterParam(event, "id") ?? "";
  if (!parseTypeId(id, "body")) {
    throw createError({ statusCode: 404, statusMessage: "No such body" });
  }
  const db = useDb(event);
  const now = new Date().toISOString();
  const [{ upcoming }, latest, all] = await Promise.all([
    listBodyMeetings(db, id, now, 0),
    getLatestMeeting(db, id, now),
    listPastMeetingMonths(db, id, now),
  ]);
  const { year, month } = getQuery(event);
  const { years, months, shown } = pickMonth(all, Number(year), Number(month));
  const past = shown ? await listPastMeetingsInMonth(db, id, shown, now) : [];
  return {
    upcoming: upcoming.map((m) => Object.assign(m, { path: meetingPath(m) })),
    latest: latest && Object.assign(latest, { path: meetingPath(latest) }),
    years,
    months,
    shown,
    past: past.map((m) => Object.assign(m, { path: meetingPath(m) })),
  };
}
