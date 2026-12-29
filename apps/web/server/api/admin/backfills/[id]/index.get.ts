import { getBackfill, parseTypeId } from "@pma/db";

/**
 * One backfill's state, before changing it.
 * @param event The current request; `id` is a backfill TypeID.
 * @returns Its source and status.
 */
export default defineEventHandler(async (event) => {
  if (!event.context.admin) await requireAdmin(event);
  const id = getRouterParam(event, "id") ?? "";
  const backfill = parseTypeId(id, "source_backfill")
    ? await getBackfill(useDb(event), id)
    : undefined;
  if (!backfill) {
    throw createError({ statusCode: 404, statusMessage: "No such backfill" });
  }
  return { id, sourceId: backfill.source_id, status: backfill.status };
});
