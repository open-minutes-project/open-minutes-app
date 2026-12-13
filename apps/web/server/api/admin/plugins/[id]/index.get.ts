import { listPluginVersions, type PluginVersionRow } from "@pma/db";
import { plugins } from "@pma/plugins";

/**
 * One plugin: whether the repository bundles it, and its saved versions.
 * @param event The current request.
 * @returns The plugin.
 */
export default defineEventHandler(
  async (
    event,
  ): Promise<{
    id: string;
    bundledVersion: string | null;
    versions: PluginVersionRow[];
  }> => {
    // Set by server/middleware/admin.ts; checked again in case it's bypassed.
    if (!event.context.admin) await requireAdmin(event);
    const id = pluginIdParam(event);
    return {
      id,
      bundledVersion: plugins.get(id)?.version ?? null,
      versions: await listPluginVersions(useDb(event), id),
    };
  },
);
