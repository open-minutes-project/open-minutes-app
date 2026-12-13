import {
  listBodyMeetings,
  listPastMeetingsInYear,
  listPastMeetingYears,
  parseTypeId,
} from "@pma/db";

/**
 * A body's upcoming meetings and one year of its past meetings.
 * @param event The current request; `id` is a body TypeID, and `?year=` picks
 *   the year of past meetings (default: the latest year with any).
 * @returns Upcoming meetings soonest first, the past years with counts, the
 *   year shown, and that year's meetings latest first, each with its path.
 */
export default defineEventHandler(async (event) => {
  const id = getRouterParam(event, "id") ?? "";
  if (!parseTypeId(id, "body")) {
    throw createError({ statusCode: 404, statusMessage: "No such body" });
  }
  const db = useDb(event);
  const now = new Date().toISOString();
  const [{ upcoming }, years] = await Promise.all([
    listBodyMeetings(db, id, now, 0),
    listPastMeetingYears(db, id, now),
  ]);
  const asked = Number(getQuery(event).year);
  const year = years.some((y) => y.year === asked) ? asked : years[0]?.year;
  const past = year ? await listPastMeetingsInYear(db, id, year, now) : [];
  return {
    upcoming: upcoming.map((m) => Object.assign(m, { path: meetingPath(m) })),
    years,
    year: year ?? null,
    past: past.map((m) => Object.assign(m, { path: meetingPath(m) })),
  };
});
