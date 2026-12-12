import { listBodyMeetings, parseTypeId } from "@pma/db";

/**
 * A body's upcoming and past meetings.
 * @param event The current request; `id` is a body TypeID.
 * @returns Upcoming meetings soonest first and past ones latest first, each
 *   with its canonical path.
 */
export default defineEventHandler(async (event) => {
  const id = getRouterParam(event, "id") ?? "";
  if (!parseTypeId(id, "body")) {
    throw createError({ statusCode: 404, statusMessage: "No such body" });
  }
  const { upcoming, past } = await listBodyMeetings(useDb(event), id);
  return {
    upcoming: upcoming.map((m) => Object.assign(m, { path: meetingPath(m) })),
    past: past.map((m) => Object.assign(m, { path: meetingPath(m) })),
  };
});
