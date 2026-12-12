import { listPlugins, type PluginSummary } from "@pma/plugins";

/**
 * The plugins a source can use, with their settings' JSON Schema.
 * @param event The current request.
 * @returns The plugins, by ID.
 */
export default defineEventHandler(async (event): Promise<PluginSummary[]> => {
  // Set by server/middleware/admin.ts; checked again in case it's bypassed.
  if (!event.context.admin) await requireAdmin(event);
  return listPlugins();
});
