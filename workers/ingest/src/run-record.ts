/**
 * The import_run record: starting a run, deciding its status, and recording
 * how it went.
 */
import type { Database, Db, ImportStatus, ImportTrigger } from "@pma/db";
import type { DateRange } from "@pma/source-sdk";
import type { Selectable } from "kysely";

import type { LogLine } from "./context.ts";
import { finishImportJobRun } from "./import-job.ts";

/** How an import went. */
export interface ImportSummary {
  runId: string;
  status: ImportStatus;
  meetingsListed: number;
  meetingsCreated: number;
  meetingsUpdated: number;
  meetingsFailed: number;
  /** Meetings of bodies the source doesn't map. */
  meetingsSkipped: number;
  /** Meetings left for the next run when the time budget ran out. */
  meetingsDeferred: number;
  versionsAdded: number;
  errors: { ref?: string; message: string }[];
}

/**
 * A summary with nothing counted yet.
 * @param runId The run.
 * @returns The summary.
 */
export function emptySummary(runId: string): ImportSummary {
  return {
    runId,
    status: "running",
    meetingsListed: 0,
    meetingsCreated: 0,
    meetingsUpdated: 0,
    meetingsFailed: 0,
    meetingsSkipped: 0,
    meetingsDeferred: 0,
    versionsAdded: 0,
    errors: [],
  };
}

const DAY_MS = 86_400_000;

/**
 * Formats a time as a UTC date.
 * @param ms Milliseconds since the epoch.
 * @returns `YYYY-MM-DD`.
 */
function isoDate(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

/**
 * The default listing window for a scheduled or manual run.
 * @param now The current time.
 * @param lookbackDays Days before today.
 * @param lookaheadDays Days after today.
 * @returns Inclusive UTC dates.
 */
export function defaultRange(
  now: Date,
  lookbackDays: number,
  lookaheadDays: number,
): DateRange {
  return {
    from: isoDate(now.getTime() - lookbackDays * DAY_MS),
    to: isoDate(now.getTime() + lookaheadDays * DAY_MS),
  };
}

/**
 * The dates a routine run lists: the lookback and lookahead, kept within the
 * source's `earliest_date` and `latest_date`, so two sources for one body
 * never overlap. History before the window is a backfill's job
 * (`source_backfill`), so a run that didn't succeed never turns the next one
 * into a reading of the whole history.
 * @param source The source.
 * @param now The current time.
 * @returns The range, or undefined when nothing is left to list.
 */
export function sourceRange(
  source: Pick<
    SourceRow,
    "lookback_days" | "lookahead_days" | "earliest_date" | "latest_date"
  >,
  now: Date,
): DateRange | undefined {
  const window = defaultRange(now, source.lookback_days, source.lookahead_days);
  const earliest = source.earliest_date;
  let { from, to } = window;
  if (earliest !== null && from < earliest) from = earliest;
  if (source.latest_date !== null && to > source.latest_date) {
    to = source.latest_date;
  }
  return from <= to ? { from, to } : undefined;
}

/** A stored source. */
export type SourceRow = Selectable<Database["source"]>;

/**
 * Records that a run started.
 * @param db The database.
 * @param source The source.
 * @param fields The run's own columns.
 * @param fields.id The run's ID.
 * @param fields.trigger Why it runs.
 * @param fields.replayOf The run it replays, if any.
 * @param fields.pluginVersion The plugin's version, or "missing".
 * @param fields.range The dates it lists.
 * @param fields.startedAt When it started.
 * @param fields.backfillId The backfill it's a chunk of, if any.
 */
export async function startRun(
  db: Db,
  source: SourceRow,
  fields: {
    id: string;
    trigger: ImportTrigger;
    replayOf: string | null;
    pluginVersion: string;
    range: DateRange | undefined;
    startedAt: string;
    backfillId?: string | undefined;
  },
): Promise<void> {
  await db
    .insertInto("import_run")
    .values({
      id: fields.id,
      source_id: source.id,
      trigger: fields.trigger,
      replay_of_id: fields.replayOf,
      plugin_id: source.plugin_id,
      plugin_version: fields.pluginVersion,
      range_from: fields.range?.from ?? null,
      range_to: fields.range?.to ?? null,
      started_at: fields.startedAt,
      backfill_id: fields.backfillId ?? null,
    })
    .execute();
  // A backfill's chunks don't stand for the source's routine health.
  if (fields.backfillId) return;
  await db
    .updateTable("source")
    .set({ last_run_id: fields.id })
    .where("id", "=", source.id)
    .execute();
}

/**
 * Decides how a run went from its counts.
 * @param summary The run so far.
 * @param listed Whether listing succeeded.
 * @returns The run's status.
 */
export function runStatus(
  summary: ImportSummary,
  listed: boolean,
): ImportStatus {
  if (!listed) return "failed";
  if (summary.meetingsFailed === 0) {
    return summary.meetingsDeferred === 0 ? "succeeded" : "partial";
  }
  const attempted = summary.meetingsListed - summary.meetingsSkipped;
  if (summary.meetingsFailed === attempted) return "failed";
  return "partial";
}

/**
 * Loads the source's body mapping.
 * @param db The database.
 * @param sourceId The source.
 * @returns `scheme\0value` → body ID.
 */
export async function loadBodyMap(
  db: Db,
  sourceId: string,
): Promise<Map<string, string>> {
  const rows = await db
    .selectFrom("source_body")
    .select(["scheme", "value", "body_id"])
    .where("source_id", "=", sourceId)
    .execute();
  return new Map(rows.map((r) => [`${r.scheme}\u0000${r.value}`, r.body_id]));
}

/**
 * Records a run's outcome, and the source's last success.
 * @param db The database.
 * @param sourceId The source.
 * @param summary The outcome.
 * @param log The plugin's log lines.
 * @param finishedAt When it ended.
 * @param run How it was queued.
 * @param run.jobRunId Its durable job run, when queued by the app.
 * @param run.backfill Whether it's a backfill's chunk, which doesn't count as
 *   the source's last success.
 */
export async function finishRun(
  db: Db,
  sourceId: string,
  summary: ImportSummary,
  log: LogLine[],
  finishedAt: string,
  run: { jobRunId?: string | undefined; backfill?: boolean } = {},
): Promise<void> {
  const { jobRunId } = run;
  await db
    .updateTable("import_run")
    .set({
      status: summary.status,
      finished_at: finishedAt,
      meetings_listed: summary.meetingsListed,
      meetings_created: summary.meetingsCreated,
      meetings_updated: summary.meetingsUpdated,
      meetings_failed: summary.meetingsFailed,
      meetings_skipped: summary.meetingsSkipped,
      versions_added: summary.versionsAdded,
      errors: JSON.stringify(summary.errors),
      log: JSON.stringify(log),
    })
    .where("id", "=", summary.runId)
    .execute();
  if (summary.status === "succeeded" && !run.backfill) {
    await db
      .updateTable("source")
      .set({
        last_success_run_id: summary.runId,
        last_success_at: finishedAt,
        updated_at: finishedAt,
      })
      .where("id", "=", sourceId)
      .execute();
  }
  if (jobRunId) {
    await finishImportJobRun(db, jobRunId, summary, finishedAt);
  }
}
