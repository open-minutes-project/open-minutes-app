import { can } from "@pma/auth";

/**
 * Saves a contributor's suggested change to a meeting, or applies an admin's
 * edit at once (ADR 0012). A plain form post from `/meetings/{id}/suggest`.
 * @param event The current request: the meeting form's fields.
 * @returns A redirect to the meeting, or back to the form with errors.
 */
export default defineEventHandler(async (event) => {
  const user = await requireCan(event, "propose");
  const form = await readForm(event);
  const id = form.meeting ?? "";
  const meeting = await useDb(event)
    .selectFrom("meeting")
    .select(["id", "title", "start_at", "time_zone"])
    .where("id", "=", id)
    .executeTakeFirst();
  if (!meeting) {
    throw createError({ statusCode: 404, statusMessage: "No such meeting" });
  }
  const parsed = parseMeetingForm(form, meeting.time_zone);
  if (!parsed.ok) {
    const query = new URLSearchParams({
      ...form,
      error: Object.keys(parsed.errors).join(","),
    });
    query.delete("meeting");
    return sendRedirect(event, `/meetings/${id}/suggest?${query}`, 303);
  }
  if (!can(user, "edit") && !parsed.reason) {
    const query = new URLSearchParams({ ...form, error: "reason" });
    query.delete("meeting");
    return sendRedirect(event, `/meetings/${id}/suggest?${query}`, 303);
  }
  const outcome = await changeMeeting(event, user, id, parsed);
  const path = meetingPath({
    id,
    title: parsed.changes.title ?? meeting.title,
    startAt: outcome === "edited" ? parsed.changes.start_at! : meeting.start_at,
    timeZone: meeting.time_zone,
  });
  return sendRedirect(event, `${path}?changed=${outcome}`, 303);
});
