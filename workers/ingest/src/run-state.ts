/**
 * What an import runs with: its dependencies, and the per-run state (the
 * plugin, its context, the source's body mapping, the document checker).
 */
import type { D1Database } from "@cloudflare/workers-types";
import {
  newTypeId,
  parseTitleRules,
  type Db,
  type ImportTrigger,
  type TitleRule,
} from "@pma/db";
import {
  createPoliteFetch,
  parseConfig,
  type DateRange,
  type PluginContext,
  type PluginFetch,
  type SourcePlugin,
} from "@pma/source-sdk";

import type { BlobStore } from "./blobs.ts";
import { createRunLogger, createSourceCache, type LogLine } from "./context.ts";
import { createDocumentChecker, type DocumentChecker } from "./documents.ts";
import {
  loadBodyMap,
  sourceRange,
  startRun,
  type ImportSummary,
  type SourceRow,
} from "./run-record.ts";
import { resolveSandboxed, type SandboxDeps } from "./sandbox.ts";

/** What the pipeline runs against. */
export interface ImportDeps {
  db: Db;
  /** The same database, for atomic batches. */
  d1: D1Database;
  /** Raw payloads. */
  blobs: BlobStore;
  plugins: ReadonlyMap<string, SourcePlugin<unknown>>;
  /**
   * Runs plugins in sandboxes, from code saved in the admin editor or built
   * from the repository. Without it, plugins run in this Worker from
   * `plugins`.
   */
  sandbox?: SandboxDeps;
  /**
   * The polite fetch plugins get (rate limits, robots.txt, retries). Share
   * one per isolate so its per-host limits hold across runs; defaults to a
   * new one per run.
   */
  fetch?: PluginFetch;
  /** The clock; defaults to the real time. */
  now?: () => Date;
  /**
   * Wall time a run may spend on meetings before it stops and leaves the
   * rest to the next run, so a long backfill finishes in steps instead of
   * outliving the queue consumer. Default ten minutes.
   */
  timeBudgetMs?: number;
}

/** One import to run. */
export interface ImportRequest {
  sourceId: string;
  trigger: ImportTrigger;
  /** Dates to list; defaults to the source's lookback and lookahead. */
  range?: DateRange;
  /** The durable job run this import belongs to, when queued by the app. */
  jobRunId?: string;
  /** The backfill this run is a chunk of; `range` is then the chunk. */
  backfillId?: string;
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
  titleRules: TitleRule[];
  documents: DocumentChecker;
  /** Raw bodies stored so far: content hash to R2 key. */
  storedBodies: Map<string, string>;
  summary: ImportSummary;
}

/**
 * Finds the plugin a source names: in a sandbox when the Worker has one,
 * else bundled in this Worker. A replay parses saved payloads with the
 * bundled plugin, since a sandbox's fetch goes to the network.
 * @param deps What the pipeline runs against.
 * @param pluginId The source's plugin.
 * @param replay Whether this is a replay.
 * @returns The plugin.
 */
export async function resolvePlugin(
  deps: ImportDeps,
  pluginId: string,
  replay = false,
): Promise<SourcePlugin<unknown>> {
  const sandboxed =
    deps.sandbox && !replay
      ? await resolveSandboxed(deps.sandbox, pluginId)
      : undefined;
  const plugin = sandboxed ?? deps.plugins.get(pluginId);
  if (!plugin) throw new Error(`no code for plugin "${pluginId}"`);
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
 * @param run.plugin The plugin, from `resolvePlugin`.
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
    plugin: SourcePlugin<unknown>;
  },
  replay?: { fetch: PluginFetch },
): Promise<RunState> {
  const { runId, summary, log, now, plugin } = run;
  const ctx: PluginContext<unknown> = {
    config: parseConfig(plugin, JSON.parse(source.config)),
    fetch: replay?.fetch ?? deps.fetch ?? createPoliteFetch(),
    log: createRunLogger(log),
    cache: createSourceCache(deps.db, source.id, now),
    now,
  };
  const bodyMap = await loadBodyMap(deps.db, source.id);
  // A replay parses saved payloads only, so it downloads nothing.
  const documents = createDocumentChecker({
    fetch: replay ? null : ctx.fetch,
    log: ctx.log,
  });
  const titleRules = parseTitleRules(source.title_rules);
  return {
    deps,
    source,
    plugin,
    ctx,
    runId,
    now,
    bodyMap,
    titleRules,
    documents,
    storedBodies: new Map(),
    summary,
  };
}

/**
 * Finds a source's plugin, keeping a failure to record on the run.
 * @param deps What the pipeline runs against.
 * @param pluginId The source's plugin.
 * @param replay Whether this is a replay.
 * @returns The plugin, or why there's none.
 */
async function tryResolve(
  deps: ImportDeps,
  pluginId: string,
  replay: boolean,
): Promise<{ plugin?: SourcePlugin<unknown>; resolveError?: unknown }> {
  try {
    return { plugin: await resolvePlugin(deps, pluginId, replay) };
  } catch (error) {
    return { resolveError: error };
  }
}

/**
 * Resolves the plugin, chooses the date range and creates the import_run row.
 * @param deps The pipeline dependencies.
 * @param source The source.
 * @param request The requested import.
 * @param replay The saved run for a replay, if any.
 * @param now The clock.
 * @returns The new run and resolved plugin, or why resolution failed.
 */
export async function beginImport(
  deps: ImportDeps,
  source: SourceRow,
  request: ImportRequest,
  replay: { runId: string; fetch: PluginFetch } | undefined,
  now: () => Date,
): Promise<{
  runId: string;
  plugin: SourcePlugin<unknown> | undefined;
  resolveError: unknown;
  range: DateRange | undefined;
}> {
  const range = request.range ?? sourceRange(source, now());
  const runId = newTypeId("import_run");
  const { plugin, resolveError } = await tryResolve(
    deps,
    source.plugin_id,
    replay !== undefined,
  );
  await startRun(deps.db, source, {
    pluginVersion: plugin?.version ?? "missing",
    id: runId,
    trigger: request.trigger,
    replayOf: replay?.runId ?? null,
    range,
    startedAt: now().toISOString(),
    backfillId: request.backfillId,
  });
  return { runId, plugin, resolveError, range };
}
