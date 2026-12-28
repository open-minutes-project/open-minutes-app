import { getBodyCoverage } from "@pma/db";

/**
 * Which of a body's meetings are missing which records.
 * @param event The current request; `id` is a body TypeID, and
 *   `?year=` keeps to one year (default: the latest 200 meetings).
 * @returns Rules, meetings with one cell per kind of record and their paths,
 *   and a summary per kind of record.
 */
export default defineEventHandler(async (event) => {
  const id = getRouterParam(event, "id") ?? "";
  const year = Number(getQuery(event).year);
  const coverage = await getBodyCoverage(
    useDb(event),
    id,
    undefined,
    Number.isInteger(year) && year > 0 ? year : undefined,
  );
  if (!coverage) {
    throw createError({ statusCode: 404, statusMessage: "No such body" });
  }
  return {
    ...coverage,
    meetings: coverage.meetings.map((m) =>
      Object.assign(m, { path: meetingPath(m) }),
    ),
  };
});
