import { revokeTranscriptionWorker } from "@pma/db";

/**
 * Revokes a transcription worker's token. A job it holds goes back to the
 * queue when its lease runs out.
 * @param event The current request.
 * @returns Nothing; 404 if there's no such worker, or it's already revoked.
 */
export default defineEventHandler(async (event): Promise<{ ok: true }> => {
  // Set by server/middleware/admin.ts; checked again in case it's bypassed.
  if (!event.context.admin) await requireAdmin(event);
  const id = getRouterParam(event, "id") ?? "";
  if (!(await revokeTranscriptionWorker(useDb(event), id, new Date()))) {
    throw createError({ statusCode: 404, statusMessage: "No such worker" });
  }
  return { ok: true };
});
