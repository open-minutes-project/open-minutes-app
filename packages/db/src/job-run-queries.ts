import type { Db } from "./index.ts";
/** Read and list queries for durable background job runs (issue #114). */
import { selectJobRuns, toJobRun } from "./job-run-rows.ts";
import {
  ACTIVE_JOB_STATUSES,
  TERMINAL_JOB_STATUSES,
  type JobRun,
} from "./job-run-types.ts";
import type { JobKind } from "./schema-imports.ts";

/**
 * Loads one run, including its requesting admin.
 * @param db The database.
 * @param id The run's TypeID.
 * @param now The current time, to tell whether it's stuck.
 * @returns The run, or undefined if it doesn't exist.
 */
export async function getJobRun(
  db: Db,
  id: string,
  now = new Date(),
): Promise<JobRun | undefined> {
  const row = await selectJobRuns(db).where("j.id", "=", id).executeTakeFirst();
  return row ? toJobRun(row, now) : undefined;
}

/** Filters and a cap for lists of job runs. */
export interface JobRunFilter {
  kind?: JobKind;
  limit?: number;
}

/**
 * Lists queued and running runs, oldest first so current work stays visible.
 * @param db The database.
 * @param filter Optional kind and limit.
 * @returns Current runs.
 */
export async function listCurrentJobRuns(
  db: Db,
  filter: JobRunFilter = {},
): Promise<JobRun[]> {
  let query = selectJobRuns(db)
    .where("j.status", "in", ACTIVE_JOB_STATUSES)
    .orderBy("j.queued_at")
    .orderBy("j.id")
    .limit(filter.limit ?? 50);
  if (filter.kind) query = query.where("j.kind", "=", filter.kind);
  return (await query.execute()).map((row) => toJobRun(row));
}

/**
 * Lists finished runs, newest first.
 * @param db The database.
 * @param filter Optional kind and limit.
 * @returns Recent runs.
 */
export async function listRecentJobRuns(
  db: Db,
  filter: JobRunFilter = {},
): Promise<JobRun[]> {
  let query = selectJobRuns(db)
    .where("j.status", "in", TERMINAL_JOB_STATUSES)
    .orderBy("j.finished_at", "desc")
    .orderBy("j.queued_at", "desc")
    .orderBy("j.id", "desc")
    .limit(filter.limit ?? 25);
  if (filter.kind) query = query.where("j.kind", "=", filter.kind);
  return (await query.execute()).map((row) => toJobRun(row));
}
