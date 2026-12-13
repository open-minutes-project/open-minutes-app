/**
 * The plugin registry, plus the settings checks the admin pages run before a
 * source is saved.
 */
import {
  checkPluginConfig,
  describePlugin,
  type BodyListing,
  type ConfigCheck,
  type DateRange,
  type PluginCallResult,
  type PluginSummary,
  type SourcePlugin,
} from "@pma/source-sdk";

import { plugins } from "./registry.ts";

export { plugins };
export type { BodyListing, ConfigCheck, PluginCallResult, PluginSummary };

/** A test run's outcome, for the admin editor. */
export interface TestRun {
  summary: PluginSummary | null;
  listing: PluginCallResult | null;
  meeting: PluginCallResult | null;
}

/** A platform's bodies and the tenant for some settings, or the error. */
export type BodiesResult =
  | { ok: true; tenant: string; bodies: BodyListing[] }
  | { ok: false; error: string; issues?: string[] };

/**
 * What the ingest Worker's `PluginService` entrypoint offers the web app's
 * admin pages over a service binding: plugin code run in sandboxes.
 */
export interface PluginServiceRpc {
  /** Reads what unsaved code declares, checking that it loads. */
  describeCode(code: string): Promise<PluginSummary>;
  /** Describes a plugin's current code. */
  describe(pluginId: string): Promise<PluginSummary>;
  /** Checks settings against a plugin's current code. */
  checkConfig(pluginId: string, config: unknown): Promise<ConfigCheck>;
  /** Lists meetings and reads the first, storing nothing. */
  testRun(
    code: string,
    config: unknown,
    range: DateRange,
    now: string,
  ): Promise<TestRun>;
  /** The plugins that recognize a URL, with the settings each proposes. */
  detect(
    url: string,
  ): Promise<{ pluginId: string; config: Record<string, unknown> }[]>;
  /** A platform's bodies for some settings. */
  listBodies(pluginId: string, config: unknown): Promise<BodiesResult>;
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
