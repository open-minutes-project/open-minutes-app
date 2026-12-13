import { buildDeactivatePlugin } from "@pma/db";

/**
 * Retires a plugin's active version, so imports run the repository's bundle
 * of it again (or the plugin stops, if the repository has none).
 * @param event The current request.
 * @returns Nothing.
 */
export default defineEventHandler(async (event): Promise<{ ok: true }> => {
  // Set by server/middleware/admin.ts; checked again in case it's bypassed.
  if (!event.context.admin) await requireAdmin(event);
  await runBatch(
    event,
    buildDeactivatePlugin(useDb(event), pluginIdParam(event)),
  );
  return { ok: true };
});
