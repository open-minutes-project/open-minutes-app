import {
  buildAdminMeetingEdit,
  normalizeAdminMeetingInput,
  parseTypeId,
} from "@pma/db";

/**
 * Applies an admin's direct edit to a meeting, locking each changed field and
 * recording it in the audit trail in one batch.
 * @param event The current request; `id` is a meeting TypeID and the body is
 *   the edit form.
 * @returns The canonical path and whether anything changed.
 */
export default defineEventHandler(async (event) => {
  const admin = event.context.admin ?? (await requireAdmin(event));
  const id = getRouterParam(event, "id") ?? "";
  if (!parseTypeId(id, "meeting")) {
    throw createError({ statusCode: 404, statusMessage: "No such meeting" });
  }
  const parsed = normalizeAdminMeetingInput(await readBody(event));
  if (!parsed.ok) {
    throw createError({
      statusCode: 422,
      statusMessage: "Check the meeting details",
      data: { errors: parsed.errors },
    });
  }
  const statements = await buildAdminMeetingEdit(
    useDb(event),
    id,
    parsed.changes,
    { actor: actorOf(admin), now: new Date().toISOString() },
  );
  if (!statements) {
    throw createError({ statusCode: 404, statusMessage: "No such meeting" });
  }
  await runBatch(event, statements);
  return {
    id,
    changed: statements.length > 0,
    path: meetingPath({
      id,
      title: parsed.changes.title,
      startAt: parsed.changes.start_at,
      timeZone: parsed.changes.time_zone,
    }),
  };
});
