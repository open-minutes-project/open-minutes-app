import { getPluginVersion, type PluginVersionRow } from "@pma/db";

/**
 * One saved version, with its code.
 * @param event The current request.
 * @returns The version.
 */
export default defineEventHandler(
  async (event): Promise<PluginVersionRow & { code: string }> => {
    // Set by server/middleware/admin.ts; checked again in case it's bypassed.
    if (!event.context.admin) await requireAdmin(event);
    const version = await getPluginVersion(
      useDb(event),
      pluginIdParam(event),
      getRouterParam(event, "versionId") ?? "",
    );
    if (!version) {
      throw createError({ statusCode: 404, statusMessage: "No such version" });
    }
    return version;
  },
);
