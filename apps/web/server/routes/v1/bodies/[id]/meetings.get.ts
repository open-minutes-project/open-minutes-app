import { getBody, publicMeetingPage } from "@pma/db";

export default defineEventHandler(async (event) => {
  const { page = "1" } = publicQuery(event, ["page"]);
  const db = useDb(event);
  const body = publicRecord(
    await getBody(db, getRouterParam(event, "id") ?? ""),
  );
  const result = await publicMeetingPage(db, body.id, Number(page));
  return {
    ...result,
    rows: result.rows.map((m) => ({
      id: m.id,
      title: m.displayTitle,
      status: m.status,
      startAt: m.startAt,
      startTimeUnknown: m.startTimeUnknown,
      timeZone: m.timeZone,
      url: siteOrigin(event) + meetingPath(m),
    })),
  };
});
