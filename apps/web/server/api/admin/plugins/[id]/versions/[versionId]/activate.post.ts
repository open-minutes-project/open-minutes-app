import { buildActivatePluginVersion, getPluginVersion } from "@pma/db";

/**
 * Makes a saved version the one imports run, retiring the one before.
 * @param event The current request.
 * @returns The active version's ID.
 */
export default defineEventHandler(async (event): Promise<{ id: string }> => {
  // The code runs with the site's identity, so this takes a recent code.
  await requireFreshAdmin(event);
  const db = useDb(event);
  const pluginId = pluginIdParam(event);
  const version = await getPluginVersion(
    db,
    pluginId,
    getRouterParam(event, "versionId") ?? "",
  );
  if (!version) {
    throw createError({ statusCode: 404, statusMessage: "No such version" });
  }
  await runBatch(
    event,
    buildActivatePluginVersion(
      db,
      pluginId,
      version.id,
      new Date().toISOString(),
    ),
  );
  return { id: version.id };
});
