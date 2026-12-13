/**
 * The plugin registry, plus the settings checks the admin pages run before a
 * source is saved.
 */
import { formatIssues, type SourcePlugin } from "@pma/source-sdk";
import { z } from "zod";

import { plugins } from "./registry.ts";

export { plugins };

/** What the admin pages show about a plugin. */
export interface PluginSummary {
  id: string;
  version: string;
  /** The settings' JSON Schema, when Zod can express it. */
  configJsonSchema: unknown;
}

/** The outcome of checking a source's settings. */
export type ConfigCheck =
  | { ok: true; config: unknown }
  | { ok: false; issues: string[] };

/**
 * Describes a plugin's settings as JSON Schema, for admins writing them.
 * @param plugin The plugin.
 * @returns The schema, or `null` if it uses something JSON Schema can't show.
 */
function settingsJsonSchema(plugin: SourcePlugin<unknown>): unknown {
  try {
    return z.toJSONSchema(plugin.configSchema, {
      io: "input",
      unrepresentable: "any",
    });
  } catch {
    return null;
  }
}

/**
 * Lists the plugins a source can use.
 * @param registry The plugins; defaults to every registered one.
 * @returns One summary per plugin, by ID.
 */
export function listPlugins(
  registry: ReadonlyMap<string, SourcePlugin<unknown>> = plugins,
): PluginSummary[] {
  return [...registry.values()]
    .map((plugin) => ({
      id: plugin.id,
      version: plugin.version,
      configJsonSchema: settingsJsonSchema(plugin),
    }))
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
  const result = plugin.configSchema.safeParse(config);
  return result.success
    ? { ok: true, config: result.data }
    : { ok: false, issues: formatIssues(result.error) };
}
