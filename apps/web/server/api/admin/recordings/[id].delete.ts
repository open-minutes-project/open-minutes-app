import { removeRecordingChannel } from "@pma/db";

/**
 * Removes a recording channel; recordings it linked stay.
 * @param event The current request.
 * @returns Nothing.
 */
export default defineEventHandler(async (event): Promise<{ ok: true }> => {
  // Set by server/middleware/admin.ts; checked again in case it's bypassed.
  if (!event.context.admin) await requireAdmin(event);
  const removed = await removeRecordingChannel(
    useDb(event),
    getRouterParam(event, "id") ?? "",
  );
  if (!removed) {
    throw createError({ statusCode: 404, statusMessage: "No such channel" });
  }
  return { ok: true };
});
