import type { Db } from "./index.ts";
/** Read and list queries for durable background job runs (issue #114). */
import {
  ACTIVE_JOB_STATUSES,
  TERMINAL_JOB_STATUSES,
  type JobRun,
  type JobSummary,
} from "./job-run-types.ts";
import type { JobKind, JobStatus, JobTrigger } from "./schema-imports.ts";

/**
 * Parses a run's stored summary.
 * @param json The database text.
 * @returns A JSON object, or an empty object if it wasn't one.
 */
function parseSummary(json: string): JobSummary {
  try {
    const value: unknown = JSON.parse(json);
    return value !== null && typeof value === "object" && !Array.isArray(value)
      ? (value as JobSummary)
      : {};
  } catch {
    return {};
  }
}

/**
 * Shapes a joined job row into the shared API type.
 * @param row The selected row.
 * @returns The job run.
 */
function toJobRun(row: {
  id: string;
  kind: JobKind;
  status: JobStatus;
  trigger: JobTrigger;
  targetId: string | null;
  requestedById: string | null;
  requesterName: string | null;
  requesterEmail: string | null;
  importRunId: string | null;
  dedupKey: string;
  summary: string;
  error: string | null;
  queuedAt: string;
  startedAt: string | null;
  finishedAt: string | null;
}): JobRun {
  return {
    id: row.id,
    kind: row.kind,
    status: row.status,
    trigger: row.trigger,
    targetId: row.targetId,
    importRunId: row.importRunId,
    dedupKey: row.dedupKey,
    requestedBy:
      row.requestedById &&
      row.requesterName !== null &&
      row.requesterEmail !== null
        ? {
            id: row.requestedById,
            name: row.requesterName,
            email: row.requesterEmail,
          }
        : null,
    summary: parseSummary(row.summary),
    error: row.error,
    queuedAt: row.queuedAt,
    startedAt: row.startedAt,
    finishedAt: row.finishedAt,
  };
}

/**
 * The base select for runs, including the requesting admin.
 * @param db The database.
 * @returns A select query over job_run.
 */
function selectJobRuns(db: Db) {
  return db
    .selectFrom("job_run as j")
    .leftJoin("auth_user as u", "u.id", "j.requested_by")
    .select([
      "j.id",
      "j.kind",
      "j.status",
      "j.trigger",
      "j.target_id as targetId",
      "j.requested_by as requestedById",
      "u.name as requesterName",
      "u.email as requesterEmail",
      "j.import_run_id as importRunId",
      "j.dedup_key as dedupKey",
      "j.summary",
      "j.error",
      "j.queued_at as queuedAt",
      "j.started_at as startedAt",
      "j.finished_at as finishedAt",
    ]);
}

/**
 * Loads one run, including its requesting admin.
 * @param db The database.
 * @param id The run's TypeID.
 * @returns The run, or undefined if it doesn't exist.
 */
export async function getJobRun(
  db: Db,
  id: string,
): Promise<JobRun | undefined> {
  const row = await selectJobRuns(db).where("j.id", "=", id).executeTakeFirst();
  return row ? toJobRun(row) : undefined;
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
