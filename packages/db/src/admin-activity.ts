import {
  loadImportDetail,
  type JobImportDetail,
} from "./admin-activity-import.ts";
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
import { parseJobLog } from "./job-run-rows.ts";
import {
  ACTIVE_JOB_STATUSES,
  type JobLogLine,
  type JobRun,
} from "./job-run-types.ts";
import type { JobKind } from "./schema-imports.ts";

export type { JobImportDetail } from "./admin-activity-import.ts";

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
 * @param now The current time, to tell which runs are stuck.
 * @returns The page, with each run's target named.
 */
export async function listActivity(
  db: Db,
  filter: JobRunPageFilter,
  now = new Date(),
): Promise<ActivityPage> {
  const page = await listJobRunPage(db, filter, now);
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

/** The run another run is part of. */
export interface JobParent {
  id: string;
  kind: JobKind;
}

/** The most child runs the detail page lists. */
const CHILD_LIMIT = 50;

/** Everything the job detail page shows. */
export interface ActivityDetail {
  run: BackgroundWorkRun;
  /** Why each action isn't offered, or null when it is. */
  actions: JobRunActions;
  /** The backfill this run is a chunk of, with its source. */
  backfill: { id: string; sourceId: string } | null;
  importRun: JobImportDetail | null;
  /** What the work logged, oldest first. */
  log: JobLogLine[];
  /** The run this one is part of. */
  parent: JobParent | null;
  /** The parts of this run, oldest first, at most CHILD_LIMIT. */
  children: BackgroundWorkRun[];
  /** How many parts it has in all. */
  childCount: number;
  history: JobRunHistoryEntry[];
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
 * Loads a run's log and its parent's kind.
 * @param db The database.
 * @param run The run.
 * @returns Its log and parent.
 */
async function loadLogAndParent(
  db: Db,
  run: JobRun,
): Promise<{ log: JobLogLine[]; parent: JobParent | null }> {
  const [row, parent] = await Promise.all([
    db
      .selectFrom("job_run")
      .select("log")
      .where("id", "=", run.id)
      .executeTakeFirst(),
    run.parentId
      ? db
          .selectFrom("job_run")
          .select(["id", "kind"])
          .where("id", "=", run.parentId)
          .executeTakeFirst()
      : undefined,
  ]);
  return { log: parseJobLog(row?.log ?? "[]"), parent: parent ?? null };
}

/**
 * Loads a run's parts, oldest first.
 * @param db The database.
 * @param id The run.
 * @param now The current time, to tell which parts are stuck.
 * @returns The first parts and how many there are in all.
 */
async function loadChildren(
  db: Db,
  id: string,
  now: Date,
): Promise<{ children: BackgroundWorkRun[]; childCount: number }> {
  const page = await listJobRunPage(
    db,
    { parentId: id, pageSize: CHILD_LIMIT },
    now,
  );
  const children = await withJobTargets(db, page.rows.toReversed());
  return { children, childCount: page.total };
}

/**
 * Loads one run with its target, import detail, log, parent, parts, history
 * and the actions an admin may take on it.
 * @param db The database.
 * @param id The run's TypeID.
 * @param now The current time, to tell whether it's stuck.
 * @returns The detail, or undefined if there's no such run.
 */
export async function getActivityDetail(
  db: Db,
  id: string,
  now = new Date(),
): Promise<ActivityDetail | undefined> {
  const run = await getJobRun(db, id, now);
  if (!run) return undefined;
  const backfillId = backfillIdOfRun(run);
  const [[withTarget], importRun, history, actions, more, children] =
    await Promise.all([
      withJobTargets(db, [run]),
      run.importRunId ? loadImportDetail(db, run.importRunId) : null,
      loadHistory(db, id),
      actionsFor(db, run),
      loadLogAndParent(db, run),
      loadChildren(db, id, now),
    ]);
  return {
    run: withTarget!,
    actions,
    backfill:
      backfillId && run.targetId
        ? { id: backfillId, sourceId: run.targetId }
        : null,
    importRun,
    ...more,
    ...children,
    history,
  };
}
