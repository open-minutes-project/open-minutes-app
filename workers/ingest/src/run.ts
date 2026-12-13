/**
 * Runs one import: lists a source's meetings, reads each, keeps every raw
 * payload, validates the plugin's output, and stores each meeting atomically.
 * A meeting that fails validation or storage is skipped and recorded on the
 * run; it never leaves partial records behind.
 */
import { newTypeId, type ImportTrigger } from "@pma/db";
import {
  createReplayFetch,
  parseGetMeetingResult,
  parseListMeetingsResult,
  responsesFromRaw,
  type DateRange,
  type PluginFetch,
  type SourcePlugin,
} from "@pma/source-sdk";

import type { LogLine } from "./context.ts";
import { listingSkipReason } from "./listing-skip.ts";
import type { PlanContext } from "./plan.ts";
import { loadRaw, salvageRaw, storeRaw } from "./raw.ts";
import {
  emptySummary,
  finishRun,
  runStatus,
  sourceRange,
  startRun,
  type ImportSummary,
} from "./run-record.ts";
import {
  prepareRun,
  resolvePlugin,
  type ImportDeps,
  type RunState,
} from "./run-state.ts";
import { SkipMeeting } from "./skip.ts";
import { planMeeting } from "./upsert.ts";

export { defaultRange, type ImportSummary } from "./run-record.ts";
export type { ImportDeps } from "./run-state.ts";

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
    titleRules: state.titleRules,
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
 * Leaves the rest of the listing for the next run. The source's last success
 * doesn't move, so a backfill picks up again from its start, finding the
 * meetings already stored unchanged.
 * @param state The run.
 * @param count Meetings not reached.
 */
function deferRest(state: RunState, count: number): void {
  state.summary.meetingsDeferred = count;
  state.summary.errors.push({
    message: `time budget reached; ${count} meetings left for the next run`,
  });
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
  const deadline = Date.now() + (deps.timeBudgetMs ?? 10 * 60_000);
  for (const [index, listed] of listing.meetings.entries()) {
    const { ref } = listed;
    if (Date.now() >= deadline) {
      deferRest(state, listing.meetings.length - index);
      break;
    }
    const skip = listingSkipReason(state, listed);
    if (skip !== undefined) {
      state.summary.meetingsSkipped += 1;
      state.ctx.log.debug(`skipped ${ref} unread: ${skip}`);
      continue;
    }
    try {
      // oxlint-disable-next-line no-await-in-loop -- one request at a time is polite to the source
      await importMeeting(state, ref);
    } catch (error) {
      if (error instanceof SkipMeeting) {
        state.summary.meetingsSkipped += 1;
        state.ctx.log.info(`skipped ${ref}: ${error.message}`);
      } else {
        state.summary.meetingsFailed += 1;
        state.summary.errors.push({ ref, message: message(error) });
      }
    }
  }
}

/**
 * Adds the document cache's outcome and the final status to a summary.
 * @param summary The run's summary.
 * @param state The run's state, if it got that far.
 * @param listed Whether listing finished.
 */
function completeSummary(
  summary: ImportSummary,
  state: RunState | undefined,
  listed: boolean,
): void {
  for (const failure of state?.documents.urgentFailures ?? []) {
    summary.errors.push({
      message: `couldn't archive ${failure.url} before it expires: ${failure.message}`,
    });
  }
  summary.documentsStored = state?.documents.stats.stored ?? 0;
  summary.bytesStored = state?.documents.stats.bytes ?? 0;
  summary.status = runStatus(summary, listed);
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
  });
  const summary = emptySummary(runId);
  const log: LogLine[] = [];
  let listed = false;
  let state: RunState | undefined;
  try {
    if (!plugin) throw resolveError;
    state = await prepareRun(
      deps,
      source,
      { runId, summary, log, now, plugin },
      replay,
    );
    if (range) await importListed(state, range);
    else
      state.ctx.log.info("nothing to list: the source's date limits are past");
    listed = true;
  } catch (error) {
    summary.errors.push({ message: message(error) });
  }
  completeSummary(summary, state, listed);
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
