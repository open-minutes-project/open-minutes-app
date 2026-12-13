import type { D1Database } from "@cloudflare/workers-types";
/**
 * Runs one import: lists a source's meetings, reads each, keeps every raw
 * payload, validates the plugin's output, and stores each meeting atomically.
 * A meeting that fails validation or storage is skipped and recorded on the
 * run; it never leaves partial records behind.
 */
import { newTypeId, type Db, type ImportTrigger } from "@pma/db";
import {
  createPoliteFetch,
  createReplayFetch,
  parseConfig,
  parseGetMeetingResult,
  parseListMeetingsResult,
  responsesFromRaw,
  type DateRange,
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
import type { PlanContext } from "./plan.ts";
import { loadRaw, salvageRaw, storeRaw } from "./raw.ts";
import {
  defaultRange,
  emptySummary,
  finishRun,
  loadBodyMap,
  runStatus,
  startRun,
  type ImportSummary,
  type SourceRow,
} from "./run-record.ts";
import { planMeeting } from "./upsert.ts";

export { defaultRange, type ImportSummary } from "./run-record.ts";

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
  /** The clock; defaults to the real time. */
  now?: () => Date;
}

/** One import to run. */
export interface ImportRequest {
  sourceId: string;
  trigger: ImportTrigger;
  /** Dates to list; defaults to the source's lookback and lookahead. */
  range?: DateRange;
}

/**
 * Describes an error for the run's error list.
 * @param error Anything thrown.
 * @returns Its message.
 */
function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** What one run carries while it imports meetings. */
interface RunState {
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
 * Reads, validates, and stores one meeting in a single batch.
 * @param state The run.
 * @param ref The plugin's reference to the meeting.
 */
async function importMeeting(state: RunState, ref: string): Promise<void> {
  const { deps, source, plugin, ctx, runId } = state;
  const run = { runId, sourceId: source.id };
  const result: unknown = await plugin.getMeeting(ctx, ref);
  const rawIds = await storeRaw(deps, run, salvageRaw(result), ref);
  const { meeting } = parseGetMeetingResult(result);
  const planCtx: PlanContext = {
    db: deps.db,
    documents: state.documents,
    source: { id: source.id, pluginId: plugin.id },
    runId,
    rawPayloadId: rawIds[0] ?? null,
    now: state.now().toISOString(),
    bodyMap: state.bodyMap,
  };
  const plan = await planMeeting(planCtx, meeting);
  await deps.d1.batch(
    plan.statements.map((s) => deps.d1.prepare(s.sql).bind(...s.parameters)),
  );
  if (plan.created) state.summary.meetingsCreated += 1;
  else state.summary.meetingsUpdated += 1;
  state.summary.versionsAdded += plan.versionsAdded;
}

/**
 * Lists the source's meetings and imports each one, one at a time.
 * @param state The run.
 * @param range The dates to list.
 */
async function importListed(state: RunState, range: DateRange): Promise<void> {
  const { deps, plugin, ctx, runId, source } = state;
  const listResult: unknown = await plugin.listMeetings(ctx, range);
  await storeRaw(
    deps,
    { runId, sourceId: source.id },
    salvageRaw(listResult),
    null,
  );
  const listing = parseListMeetingsResult(listResult);
  state.summary.meetingsListed = listing.meetings.length;
  for (const { ref } of listing.meetings) {
    try {
      // oxlint-disable-next-line no-await-in-loop -- one request at a time is polite to the source
      await importMeeting(state, ref);
    } catch (error) {
      state.summary.meetingsFailed += 1;
      state.summary.errors.push({ ref, message: message(error) });
    }
  }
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
async function prepareRun(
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
    fetch: replay?.fetch ?? deps.fetch ?? createPoliteFetch(),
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

/**
 * Runs an import for one source and records it.
 * @param deps What the pipeline runs against.
 * @param request The source and why it's running.
 * @param replay For a replay: the run whose payloads to parse again.
 * @returns The run's outcome.
 */
export async function runImport(
  deps: ImportDeps,
  request: ImportRequest,
  replay?: { runId: string; fetch: PluginFetch },
): Promise<ImportSummary> {
  const now = deps.now ?? (() => new Date());
  const source = await deps.db
    .selectFrom("source")
    .selectAll()
    .where("id", "=", request.sourceId)
    .executeTakeFirstOrThrow();
  const range =
    request.range ??
    defaultRange(now(), source.lookback_days, source.lookahead_days);
  const runId = newTypeId("import_run");
  await startRun(deps.db, source, {
    pluginVersion: deps.plugins.get(source.plugin_id)?.version ?? "missing",
    id: runId,
    trigger: request.trigger,
    replayOf: replay?.runId ?? null,
    range,
    startedAt: now().toISOString(),
  });
  const summary = emptySummary(runId);
  const log: LogLine[] = [];
  let listed = false;
  let state: RunState | undefined;
  try {
    state = await prepareRun(
      deps,
      source,
      { runId, summary, log, now },
      replay,
    );
    await importListed(state, range);
    listed = true;
  } catch (error) {
    summary.errors.push({ message: message(error) });
  }
  for (const failure of state?.documents.urgentFailures ?? []) {
    summary.errors.push({
      message: `couldn't archive ${failure.url} before it expires: ${failure.message}`,
    });
  }
  summary.documentsStored = state?.documents.stats.stored ?? 0;
  summary.bytesStored = state?.documents.stats.bytes ?? 0;
  summary.status = runStatus(summary, listed);
  await finishRun(deps.db, source.id, summary, log, now().toISOString());
  return summary;
}

/**
 * Parses an earlier run's raw payloads again with the current plugin, without
 * fetching: for when a parser bug is fixed.
 * @param deps What the pipeline runs against.
 * @param runId The run to replay.
 * @returns The new run's outcome.
 */
export async function replayImport(
  deps: ImportDeps,
  runId: string,
): Promise<ImportSummary> {
  const original = await deps.db
    .selectFrom("import_run")
    .select(["source_id", "range_from", "range_to"])
    .where("id", "=", runId)
    .executeTakeFirstOrThrow();
  const raw = await loadRaw(deps, runId);
  const { fetch: replayFetch } = createReplayFetch(responsesFromRaw(raw));
  return await runImport(
    deps,
    {
      sourceId: original.source_id,
      trigger: "replay",
      ...(original.range_from && original.range_to
        ? { range: { from: original.range_from, to: original.range_to } }
        : {}),
    },
    { runId, fetch: replayFetch },
  );
}
