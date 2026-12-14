import { adminMeetingFieldValues, parseTypeId } from "@pma/db";

/**
 * The editable values of one meeting for its admin form.
 * @param event The current request; `id` is a meeting TypeID.
 * @returns The meeting's editable fields and canonical path.
 */
export default defineEventHandler(async (event) => {
  if (!event.context.admin) await requireAdmin(event);
  const id = getRouterParam(event, "id") ?? "";
  const values = parseTypeId(id, "meeting")
    ? await adminMeetingFieldValues(useDb(event), id)
    : undefined;
  if (!values) {
    throw createError({ statusCode: 404, statusMessage: "No such meeting" });
  }
  return {
    id,
    title: values.title,
    status: values.status,
    startAt: values.start_at,
    endAt: values.end_at,
    timeZone: values.time_zone,
    location: values.location,
    closed: values.closed,
    url: values.url,
    path: meetingPath({
      id,
      title: values.title,
      startAt: values.start_at,
      timeZone: values.time_zone,
    }),
  };
});
