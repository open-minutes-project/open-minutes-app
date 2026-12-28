/**
 * Runs one import: lists a source's meetings, reads each, keeps every raw
 * payload, validates the plugin's output, and stores each meeting atomically.
 * A meeting that fails validation or storage is skipped and recorded on the
 * run; it never leaves partial records behind.
 */
import {
  createReplayFetch,
  parseGetMeetingResult,
  parseListMeetingsResult,
  responsesFromRaw,
  type DateRange,
  type PluginFetch,
} from "@pma/source-sdk";

import type { LogLine } from "./context.ts";
import { jobCheckIn, type CheckIn } from "./job-check-in.ts";
import { listingSkipReason } from "./listing-skip.ts";
import type { PlanContext } from "./plan.ts";
import { loadRaw, salvageRaw, storeRaw } from "./raw.ts";
import {
  emptySummary,
  finishRun,
  runStatus,
  type ImportSummary,
} from "./run-record.ts";
import {
  beginImport,
  prepareRun,
  type ImportDeps,
  type ImportRequest,
  type RunState,
} from "./run-state.ts";
import { SkipMeeting } from "./skip.ts";
import { planMeeting } from "./upsert.ts";

export type { ImportSummary } from "./run-record.ts";
export type { ImportDeps, ImportRequest } from "./run-state.ts";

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
  const run = { runId, sourceId: source.id, stored: state.storedBodies };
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
 * Leaves the rest of the listing because an admin asked the run to stop.
 * @param state The run.
 * @param count Meetings not reached.
 */
function stopRest(state: RunState, count: number): void {
  state.summary.meetingsDeferred = count;
  state.summary.errors.push({
    message: `stopped by an admin; ${count} meetings left for the next run`,
  });
}

/**
 * Lists the source's meetings and imports each one, one at a time,
 * reporting in between meetings and stopping there when asked.
 * @param state The run.
 * @param range The dates to list.
 * @param checkIn Reports progress; says whether to stop.
 */
async function importListed(
  state: RunState,
  range: DateRange,
  checkIn: CheckIn,
): Promise<void> {
  const { deps, plugin, ctx, runId, source } = state;
  const listResult: unknown = await plugin.listMeetings(ctx, range);
  await storeRaw(
    deps,
    { runId, sourceId: source.id, stored: state.storedBodies },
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
    // oxlint-disable-next-line no-await-in-loop -- reports between meetings
    if (await checkIn()) {
      stopRest(state, listing.meetings.length - index);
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
      message: `couldn't read ${failure.url} before it expires: ${failure.message}`,
    });
  }
  summary.status = runStatus(summary, listed);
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
  // A queued message may arrive after an admin switched the source off.
  if (!source.enabled && !replay) throw new Error("Source is disabled");
  const { range, runId, plugin, resolveError } = await beginImport(
    deps,
    source,
    request,
    replay,
    now,
  );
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
    const checkIn = jobCheckIn(deps.db, request.jobRunId, now);
    if (range) await importListed(state, range, checkIn);
    else
      state.ctx.log.info("nothing to list: the source's date limits are past");
    listed = true;
  } catch (error) {
    summary.errors.push({ message: message(error) });
  }
  completeSummary(summary, state, listed);
  await finishRun(deps.db, source.id, summary, log, now().toISOString(), {
    jobRunId: request.jobRunId,
    backfill: request.backfillId !== undefined,
  });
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
