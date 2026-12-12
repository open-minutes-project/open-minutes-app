import { getBodyCoverage } from "@pma/db";

/**
 * Which of a body's meetings are missing which records.
 * @param event The current request; `id` is a body TypeID.
 * @returns Rules, meetings with one cell per kind of record and their paths,
 *   and a summary per kind of record.
 */
export default defineEventHandler(async (event) => {
  const id = getRouterParam(event, "id") ?? "";
  const coverage = await getBodyCoverage(useDb(event), id);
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
