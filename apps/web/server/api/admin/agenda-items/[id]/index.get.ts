import { parseTypeId } from "@pma/db";

/**
 * An agenda item and where its discussion starts, before changing it.
 * @param event The current request; `id` is an agenda item TypeID.
 * @returns The item's title, meeting and transcript start.
 */
export default defineEventHandler(async (event) => {
  if (!event.context.admin) await requireAdmin(event);
  const id = getRouterParam(event, "id") ?? "";
  const item = parseTypeId(id, "agenda_item")
    ? await useDb(event)
        .selectFrom("agenda_item")
        .select([
          "id",
          "title",
          "meeting_id as meetingId",
          "transcript_artifact_id as artifactId",
          "transcript_start_ms as offset",
        ])
        .where("id", "=", id)
        .executeTakeFirst()
    : undefined;
  if (!item) {
    throw createError({
      statusCode: 404,
      statusMessage: "No such agenda item",
    });
  }
  return item;
});
