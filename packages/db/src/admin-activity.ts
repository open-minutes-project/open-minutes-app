/**
 * The data behind the admin Activity pages (issue #144): one paged list of
 * every job run, and one run's detail and history.
 */
import { withJobTargets, type BackgroundWorkRun } from "./admin-jobs.ts";
import type { Db } from "./index.ts";
import {
  backfillIdOfRun,
  jobRunActions,
  RETRY_ALREADY_ACTIVE,
  retryDedupKey,
  type JobRunActions,
} from "./job-run-actions.ts";
import { listJobRunPage, type JobRunPageFilter } from "./job-run-page.ts";
import { getJobRun } from "./job-run-queries.ts";
import { ACTIVE_JOB_STATUSES, type JobRun } from "./job-run-types.ts";

/** One page of the Activity list, with target names. */
export interface ActivityPage {
  total: number;
  page: number;
  pageSize: number;
  rows: BackgroundWorkRun[];
}

/**
 * Lists one page of every kind of job run for the Activity page.
 * @param db The database.
 * @param filter Filters and the page.
 * @returns The page, with each run's target named.
 */
export async function listActivity(
  db: Db,
  filter: JobRunPageFilter,
): Promise<ActivityPage> {
  const page = await listJobRunPage(db, filter);
  return { ...page, rows: await withJobTargets(db, page.rows) };
}

/** One entry in a run's history: something a person did to it. */
export interface JobRunHistoryEntry {
  /** job_run.create, job_run.cancel or job_run.retry. */
  action: string;
  at: string;
  actorName: string | null;
  actorEmail: string | null;
  /** For a retry, the run it retried; for a retried run, its retry. */
  relatedRunId: string | null;
}

/** An import run's detail, for a job that ran an import. */
export interface JobImportDetail {
  id: string;
  rangeFrom: string | null;
  rangeTo: string | null;
  pluginId: string;
  pluginVersion: string;
  meetingsListed: number;
  meetingsCreated: number;
  meetingsUpdated: number;
  meetingsFailed: number;
  meetingsSkipped: number;
  versionsAdded: number;
  /** The plugin's log lines, at most the last 200. */
  log: string[];
  /** Per-meeting errors, at most the first 100. */
  errors: { ref?: string; message: string }[];
}

/** Everything the job detail page shows. */
export interface ActivityDetail {
  run: BackgroundWorkRun;
  /** Why Retry or Cancel isn't offered, or null when it is. */
  actions: { retry: string | null; cancel: string | null };
  /** The backfill this run is a chunk of, with its source. */
  backfill: { id: string; sourceId: string } | null;
  importRun: JobImportDetail | null;
  history: JobRunHistoryEntry[];
}

/**
 * Parses a JSON array column, keeping only entries that pass a check.
 * @param json The stored text.
 * @param keep Whether an entry is the expected shape.
 * @returns The entries.
 */
function parseArray<T>(
  json: string,
  keep: (value: unknown) => value is T,
): T[] {
  try {
    const value: unknown = JSON.parse(json);
    return Array.isArray(value) ? value.filter((entry) => keep(entry)) : [];
  } catch {
    return [];
  }
}

/**
 * Whether a value is a log line.
 * @param value Anything.
 * @returns True for a string.
 */
function isString(value: unknown): value is string {
  return typeof value === "string";
}

/**
 * Whether a value is a run error entry.
 * @param value Anything.
 * @returns True for an object with a string message.
 */
function isRunError(
  value: unknown,
): value is { ref?: string; message: string } {
  return (
    value !== null &&
    typeof value === "object" &&
    typeof (value as { message?: unknown }).message === "string"
  );
}

/**
 * Loads an import run's counts, log and errors.
 * @param db The database.
 * @param id The import run.
 * @returns Its detail, or null if it doesn't exist.
 */
async function loadImportDetail(
  db: Db,
  id: string,
): Promise<JobImportDetail | null> {
  const row = await db
    .selectFrom("import_run")
    .selectAll()
    .where("id", "=", id)
    .executeTakeFirst();
  if (!row) return null;
  return {
    id: row.id,
    rangeFrom: row.range_from,
    rangeTo: row.range_to,
    pluginId: row.plugin_id,
    pluginVersion: row.plugin_version,
    meetingsListed: row.meetings_listed,
    meetingsCreated: row.meetings_created,
    meetingsUpdated: row.meetings_updated,
    meetingsFailed: row.meetings_failed,
    meetingsSkipped: row.meetings_skipped,
    versionsAdded: row.versions_added,
    log: parseArray(row.log, isString).slice(-200),
    errors: parseArray(row.errors, isRunError).slice(0, 100),
  };
}

/**
 * Reads the other run an audit event links to.
 * @param action The audit action.
 * @param after The event's stored `after` JSON.
 * @returns The related run ID, or null.
 */
function relatedRun(action: string, after: string | null): string | null {
  if (!after) return null;
  try {
    const value = JSON.parse(after) as Record<string, unknown>;
    const id = action === "job_run.retry" ? value.retryRunId : value.retryOf;
    return typeof id === "string" ? id : null;
  } catch {
    return null;
  }
}

/**
 * Lists what people did to a run, oldest first.
 * @param db The database.
 * @param id The run.
 * @returns The history.
 */
async function loadHistory(db: Db, id: string): Promise<JobRunHistoryEntry[]> {
  const rows = await db
    .selectFrom("audit_event as a")
    .leftJoin("auth_user as u", "u.id", "a.actor_id")
    .select([
      "a.action",
      "a.at",
      "a.after",
      "u.name as actorName",
      "u.email as actorEmail",
    ])
    .where("a.target_id", "=", id)
    .where("a.action", "like", "job_run.%")
    .orderBy("a.at")
    .orderBy("a.id")
    .execute();
  return rows.map((row) => ({
    action: row.action,
    at: row.at,
    actorName: row.actorName,
    actorEmail: row.actorEmail,
    relatedRunId: relatedRun(row.action, row.after),
  }));
}

/**
 * Decides a run's actions, and holds back Retry while the same work is
 * already queued or running, since queueing it again would be refused.
 * @param db The database.
 * @param run The run.
 * @returns For each action, null when it applies or the reason it doesn't.
 */
async function actionsFor(db: Db, run: JobRun): Promise<JobRunActions> {
  const actions = jobRunActions(run);
  const key = actions.retry === null ? retryDedupKey(run) : null;
  if (!key) return actions;
  const active = await db
    .selectFrom("job_run")
    .select("id")
    .where("dedup_key", "=", key)
    .where("status", "in", ACTIVE_JOB_STATUSES)
    .executeTakeFirst();
  return active ? { ...actions, retry: RETRY_ALREADY_ACTIVE } : actions;
}

/**
 * Loads one run with its target, import detail, history and the actions an
 * admin may take on it.
 * @param db The database.
 * @param id The run's TypeID.
 * @returns The detail, or undefined if there's no such run.
 */
export async function getActivityDetail(
  db: Db,
  id: string,
): Promise<ActivityDetail | undefined> {
  const run = await getJobRun(db, id);
  if (!run) return undefined;
  const backfillId = backfillIdOfRun(run);
  const [[withTarget], importRun, history, actions] = await Promise.all([
    withJobTargets(db, [run]),
    run.importRunId ? loadImportDetail(db, run.importRunId) : null,
    loadHistory(db, id),
    actionsFor(db, run),
  ]);
  return {
    run: withTarget!,
    actions,
    backfill:
      backfillId && run.targetId
        ? { id: backfillId, sourceId: run.targetId }
        : null,
    importRun,
    history,
  };
}
