import { getMeeting } from "@pma/db";

export default defineEventHandler(async (event) => {
  publicQuery(event, []);
  const m = publicRecord(
    await getMeeting(useDb(event), getRouterParam(event, "id") ?? ""),
  );
  return publicMeetingDetail(m, siteOrigin(event));
});
