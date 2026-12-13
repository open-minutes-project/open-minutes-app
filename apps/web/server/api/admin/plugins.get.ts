import { listSavedPlugins } from "@pma/db";
import { listPlugins, type PluginSummary } from "@pma/plugins";

/** A plugin a source can use, and where its running code comes from. */
export interface PluginEntry extends PluginSummary {
  /** Whether the repository bundles it. */
  bundled: boolean;
  /** The editor version running instead of the bundle, if any. */
  activeVersion: string | null;
  /** Versions saved in the editor. */
  savedVersions: number;
}

/**
 * The plugins a source can use, with their settings' JSON Schema: those
 * built from the repository, and those written in the admin editor.
 * @param event The current request.
 * @returns The plugins, by ID.
 */
export default defineEventHandler(async (event): Promise<PluginEntry[]> => {
  // Set by server/middleware/admin.ts; checked again in case it's bypassed.
  if (!event.context.admin) await requireAdmin(event);
  const saved = new Map(
    (await listSavedPlugins(useDb(event))).map((p) => [p.pluginId, p]),
  );
  // listPlugins builds fresh summaries on each call.
  const bundled: PluginEntry[] = listPlugins().map((p) =>
    Object.assign(p, {
      bundled: true,
      activeVersion: saved.get(p.id)?.activeVersion ?? null,
      savedVersions: saved.get(p.id)?.versions ?? 0,
    }),
  );
  const service = event.context.cloudflare?.env.INGEST;
  const editorOnly = await Promise.all(
    [...saved.values()]
      .filter((p) => !bundled.some((b) => b.id === p.pluginId))
      .map(async (p): Promise<PluginEntry> => {
        const summary =
          p.activeVersion && service
            ? await service.describe(p.pluginId).catch(() => null)
            : null;
        return {
          id: p.pluginId,
          version: p.activeVersion ?? "not active",
          configJsonSchema: summary?.configJsonSchema ?? null,
          bundled: false,
          activeVersion: p.activeVersion,
          savedVersions: p.versions,
        };
      }),
  );
  return [...bundled, ...editorOnly].toSorted((a, b) =>
    a.id.localeCompare(b.id),
  );
});
