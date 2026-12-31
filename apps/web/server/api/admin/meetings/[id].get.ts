import { adminMeetingFieldValues, meetingHolder, parseTypeId } from "@pma/db";

/**
 * The editable values of one meeting for its admin form.
 * @param event The current request; `id` is a meeting TypeID.
 * @returns The meeting's editable fields, public body and canonical path.
 */
export default defineEventHandler(async (event) => {
  if (!event.context.admin) await requireAdmin(event);
  const id = getRouterParam(event, "id") ?? "";
  const db = useDb(event);
  const [values, holder, start] = parseTypeId(id, "meeting")
    ? await Promise.all([
        adminMeetingFieldValues(db, id),
        meetingHolder(db, id),
        db
          .selectFrom("meeting")
          .select("start_time_unknown as unknown")
          .where("id", "=", id)
          .executeTakeFirst(),
      ])
    : [];
  if (!values) {
    throw createError({ statusCode: 404, statusMessage: "No such meeting" });
  }
  return {
    id,
    title: values.title,
    status: values.status,
    startAt: values.start_at,
    startTimeUnknown: start?.unknown === 1,
    endAt: values.end_at,
    timeZone: values.time_zone,
    location: values.location,
    closed: values.closed,
    url: values.url,
    ...holder,
    path: meetingPath({
      id,
      title: values.title,
      startAt: values.start_at,
      timeZone: values.time_zone,
    }),
  };
});
