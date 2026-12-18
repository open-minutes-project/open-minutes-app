/**
 * The Activity page's paged list of every job run, and the Overview's job
 * counts (issue #144).
 */
import type { Expression, ExpressionBuilder, SqlBool } from "kysely";

import type { Db } from "./index.ts";
import { selectJobRuns, toJobRun } from "./job-run-rows.ts";
import { ACTIVE_JOB_STATUSES, type JobRun } from "./job-run-types.ts";
import type {
  JobKind,
  JobRunTable,
  JobStatus,
  JobTrigger,
} from "./schema-imports.ts";
import type { Database } from "./schema.ts";

/** Filters for the Activity page's list of every run (issue #144). */
export interface JobRunPageFilter {
  kinds?: readonly JobKind[];
  statuses?: readonly JobStatus[];
  trigger?: JobTrigger;
  /** A source for imports, a meeting for targeted transcriptions. */
  targetId?: string;
  /** Runs queued at or after this instant, ISO 8601. */
  queuedFrom?: string;
  /** Runs queued before this instant, ISO 8601. */
  queuedBefore?: string;
  /** Runs that finished at or after this instant, ISO 8601. */
  finishedFrom?: string;
  /** Only runs that are stuck at this instant, ISO 8601. */
  stuckAt?: string;
  /** Only the children of this run. */
  parentId?: string;
  /** 1-based page number. */
  page?: number;
  pageSize?: number;
}

/** One page of runs and how many match in all. */
export interface JobRunPage {
  total: number;
  page: number;
  pageSize: number;
  rows: JobRun[];
}

/**
 * The Activity filters as one WHERE condition over `job_run as j`.
 * @param eb The expression builder.
 * @param filter The filters.
 * @returns The condition; true when no filter is set.
 */
function jobRunFilter(
  eb: ExpressionBuilder<Database & { j: JobRunTable }, "j">,
  filter: JobRunPageFilter,
): Expression<SqlBool> {
  const conditions: Expression<SqlBool>[] = [];
  if (filter.kinds?.length) conditions.push(eb("j.kind", "in", filter.kinds));
  if (filter.statuses?.length) {
    conditions.push(eb("j.status", "in", filter.statuses));
  }
  if (filter.trigger) conditions.push(eb("j.trigger", "=", filter.trigger));
  if (filter.targetId) {
    conditions.push(eb("j.target_id", "=", filter.targetId));
  }
  if (filter.queuedFrom) {
    conditions.push(eb("j.queued_at", ">=", filter.queuedFrom));
  }
  if (filter.queuedBefore) {
    conditions.push(eb("j.queued_at", "<", filter.queuedBefore));
  }
  if (filter.finishedFrom) {
    conditions.push(eb("j.finished_at", ">=", filter.finishedFrom));
  }
  if (filter.stuckAt) {
    conditions.push(
      eb("j.status", "in", ACTIVE_JOB_STATUSES),
      eb("j.deadline_at", "<", filter.stuckAt),
    );
  }
  if (filter.parentId) conditions.push(eb("j.parent_id", "=", filter.parentId));
  return eb.and(conditions);
}

/**
 * Lists one page of runs of every kind, newest queued first, with the total
 * that match. Uses the queued_at, kind, status and target indexes, so it
 * stays quick as the table grows.
 * @param db The database.
 * @param filter Filters and the page.
 * @param now The current time, to tell which runs are stuck.
 * @returns The page.
 */
export async function listJobRunPage(
  db: Db,
  filter: JobRunPageFilter = {},
  now = new Date(),
): Promise<JobRunPage> {
  const pageSize = Math.min(Math.max(filter.pageSize ?? 25, 1), 100);
  const page = Math.max(Math.trunc(filter.page ?? 1), 1);
  const [rows, count] = await Promise.all([
    selectJobRuns(db)
      .where((eb) => jobRunFilter(eb, filter))
      .orderBy("j.queued_at", "desc")
      .orderBy("j.id", "desc")
      .limit(pageSize)
      .offset((page - 1) * pageSize)
      .execute(),
    db
      .selectFrom("job_run as j")
      .select((eb) => eb.fn.countAll<number>().as("count"))
      .where((eb) => jobRunFilter(eb, filter))
      .executeTakeFirstOrThrow(),
  ]);
  return {
    total: Number(count.count),
    page,
    pageSize,
    rows: rows.map((row) => toJobRun(row, now)),
  };
}

/** Counts behind the Overview's job tiles. */
export interface JobRunHealth {
  queued: number;
  running: number;
  /** When the longest-waiting queued run was queued, or null. */
  oldestQueuedAt: string | null;
  /** Runs that failed or partly failed since `since`. */
  failedSince: number;
  /** Queued or running runs past their deadline. */
  stuck: number;
}

/**
 * Counts queued, running, stuck and recently failed runs.
 * @param db The database.
 * @param since Count failures that finished at or after this instant.
 * @param now The current time, ISO 8601, to count stuck runs.
 * @returns The counts.
 */
export async function getJobRunHealth(
  db: Db,
  since: string,
  now: string,
): Promise<JobRunHealth> {
  const [active, failed, stuck] = await Promise.all([
    db
      .selectFrom("job_run")
      .select((eb) => [
        "status",
        eb.fn.countAll<number>().as("count"),
        eb.fn.min("queued_at").as("oldest"),
      ])
      .where("status", "in", ACTIVE_JOB_STATUSES)
      .groupBy("status")
      .execute(),
    db
      .selectFrom("job_run")
      .select((eb) => eb.fn.countAll<number>().as("count"))
      .where("status", "in", ["failed", "partial"])
      .where("finished_at", ">=", since)
      .executeTakeFirstOrThrow(),
    db
      .selectFrom("job_run")
      .select((eb) => eb.fn.countAll<number>().as("count"))
      .where("status", "in", ACTIVE_JOB_STATUSES)
      .where("deadline_at", "<", now)
      .executeTakeFirstOrThrow(),
  ]);
  const queued = active.find((row) => row.status === "queued");
  const running = active.find((row) => row.status === "running");
  return {
    queued: Number(queued?.count ?? 0),
    running: Number(running?.count ?? 0),
    oldestQueuedAt: queued?.oldest ?? null,
    failedSince: Number(failed.count),
    stuck: Number(stuck.count),
  };
}
