/**
 * The plugin registry, plus the settings checks the admin pages run before a
 * source is saved.
 */
import {
  checkPluginConfig,
  describePlugin,
  type ConfigCheck,
  type PluginSummary,
  type SourcePlugin,
} from "@pma/source-sdk";

import { plugins } from "./registry.ts";

export { plugins };
export type { ConfigCheck, PluginSummary };

/**
 * Lists the plugins a source can use.
 * @param registry The plugins; defaults to every registered one.
 * @returns One summary per plugin, by ID.
 */
export function listPlugins(
  registry: ReadonlyMap<string, SourcePlugin<unknown>> = plugins,
): PluginSummary[] {
  return [...registry.values()]
    .map((plugin) => describePlugin(plugin))
    .toSorted((a, b) => a.id.localeCompare(b.id));
}

/**
 * Checks a source's settings against its plugin's `configSchema`, the same
 * check the ingest Worker runs before every import.
 * @param pluginId The plugin the source uses.
 * @param config The settings, as parsed JSON.
 * @param registry The plugins; defaults to every registered one.
 * @returns The parsed settings, or one line per problem.
 */
export function checkSourceConfig(
  pluginId: string,
  config: unknown,
  registry: ReadonlyMap<string, SourcePlugin<unknown>> = plugins,
): ConfigCheck {
  const plugin = registry.get(pluginId);
  if (!plugin) return { ok: false, issues: [`no plugin "${pluginId}"`] };
  return checkPluginConfig(plugin, config);
}
