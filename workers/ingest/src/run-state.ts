/**
 * What an import runs with: its dependencies, and the per-run state (the
 * plugin, its context, the source's body mapping, the document cache).
 */
import type { D1Database } from "@cloudflare/workers-types";
import type { Db } from "@pma/db";
import {
  createPoliteFetch,
  parseConfig,
  type PluginContext,
  type PluginFetch,
  type SourcePlugin,
} from "@pma/source-sdk";

import type { BlobStore } from "./blobs.ts";
import { createRunLogger, createSourceCache, type LogLine } from "./context.ts";
import {
  createDocumentCache,
  type DocumentCache,
  type DocumentStore,
} from "./documents.ts";
import {
  loadBodyMap,
  type ImportSummary,
  type SourceRow,
} from "./run-record.ts";

/** What the pipeline runs against. */
export interface ImportDeps {
  db: Db;
  /** The same database, for atomic batches. */
  d1: D1Database;
  /** Raw payloads. */
  blobs: BlobStore;
  /** Cached copies of artifacts' documents, keyed by content hash. */
  documents: DocumentStore;
  plugins: ReadonlyMap<string, SourcePlugin<unknown>>;
  /**
   * The polite fetch plugins get (rate limits, robots.txt, retries). Share
   * one per isolate so its per-host limits hold across runs; defaults to a
   * new one per run.
   */
  fetch?: PluginFetch;
  /**
   * The same, without robots.txt, for sources exempted from it
   * (`source.obey_robots = 0`). Defaults to a new one per run.
   */
  fetchIgnoringRobots?: PluginFetch;
  /** The clock; defaults to the real time. */
  now?: () => Date;
  /**
   * Wall time a run may spend on meetings before it stops and leaves the
   * rest to the next run, so a long backfill finishes in steps instead of
   * outliving the queue consumer. Default ten minutes.
   */
  timeBudgetMs?: number;
}

/** What one run carries while it imports meetings. */
export interface RunState {
  deps: ImportDeps;
  source: SourceRow;
  plugin: SourcePlugin<unknown>;
  ctx: PluginContext<unknown>;
  runId: string;
  now: () => Date;
  bodyMap: Map<string, string>;
  documents: DocumentCache;
  summary: ImportSummary;
}

/**
 * The fetch a source's plugin gets: polite, and obeying robots.txt unless
 * the source is exempt.
 * @param deps What the pipeline runs against.
 * @param source The source.
 * @returns The fetch.
 */
function hostFetch(deps: ImportDeps, source: SourceRow): PluginFetch {
  if (source.obey_robots === 0) {
    return deps.fetchIgnoringRobots ?? createPoliteFetch({ obeyRobots: false });
  }
  return deps.fetch ?? createPoliteFetch();
}

/**
 * Finds the plugin a source names.
 * @param deps What the pipeline runs against.
 * @param pluginId The source's plugin.
 * @returns The plugin.
 */
function bundledPlugin(
  deps: ImportDeps,
  pluginId: string,
): SourcePlugin<unknown> {
  const plugin = deps.plugins.get(pluginId);
  if (!plugin)
    throw new Error(`plugin "${pluginId}" isn't bundled in this Worker`);
  return plugin;
}

/**
 * Sets up what a run needs: the plugin, its context, the body mapping and the
 * document cache.
 * @param deps What the pipeline runs against.
 * @param source The source.
 * @param run The run's own pieces.
 * @param run.runId Its ID.
 * @param run.summary Its outcome so far.
 * @param run.log Where the plugin's log lines go.
 * @param run.now The clock.
 * @param replay For a replay: the fetch that serves saved payloads.
 * @returns The run's state.
 */
export async function prepareRun(
  deps: ImportDeps,
  source: SourceRow,
  run: {
    runId: string;
    summary: ImportSummary;
    log: LogLine[];
    now: () => Date;
  },
  replay?: { fetch: PluginFetch },
): Promise<RunState> {
  const { runId, summary, log, now } = run;
  const plugin = bundledPlugin(deps, source.plugin_id);
  const ctx: PluginContext<unknown> = {
    config: parseConfig(plugin, JSON.parse(source.config)),
    fetch: replay?.fetch ?? hostFetch(deps, source),
    log: createRunLogger(log),
    cache: createSourceCache(deps.db, source.id, now),
    now,
  };
  const bodyMap = await loadBodyMap(deps.db, source.id);
  // A replay parses saved payloads only, so it downloads nothing.
  const documents = createDocumentCache({
    store: deps.documents,
    fetch: replay ? null : ctx.fetch,
    log: ctx.log,
  });
  return { deps, source, plugin, ctx, runId, now, bodyMap, documents, summary };
}
