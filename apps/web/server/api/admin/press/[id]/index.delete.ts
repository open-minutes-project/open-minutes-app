import { buildDeletePressItem, parseTypeId } from "@pma/db";

/**
 * Deletes a press item and its links.
 * @param event The current request; `id` is a press item TypeID.
 * @returns Nothing (204).
 */
export default defineEventHandler(async (event): Promise<null> => {
  // Set by server/middleware/admin.ts; checked again in case it's bypassed.
  if (!event.context.admin) await requireAdmin(event);
  const id = getRouterParam(event, "id") ?? "";
  if (!parseTypeId(id, "press_item")) {
    throw createError({ statusCode: 404, statusMessage: "No such press item" });
  }
  await runBatch(event, buildDeletePressItem(useDb(event), id));
  setResponseStatus(event, 204);
  return null;
});
