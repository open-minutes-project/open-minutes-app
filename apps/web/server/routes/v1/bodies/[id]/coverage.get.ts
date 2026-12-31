import { getBodyCoverage } from "@pma/db";

export default defineEventHandler(async (event) => {
  const { year } = publicQuery(event, ["year"]);
  const bodyId = getRouterParam(event, "id") ?? "";
  const result = publicRecord(
    await getBodyCoverage(
      useDb(event),
      bodyId,
      undefined,
      year ? Number(year) : undefined,
    ),
  );
  return {
    bodyId,
    summary: result.summary,
    meetings: result.meetings.map((m) => ({
      id: m.id,
      title: m.displayTitle,
      status: m.status,
      startAt: m.startAt,
      startTimeUnknown: m.startTimeUnknown,
      timeZone: m.timeZone,
      cells: m.cells,
      url: siteOrigin(event) + meetingPath(m),
    })),
  };
});
