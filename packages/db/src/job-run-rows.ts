/**
 * How a job_run row is selected and shaped into a JobRun. Shared by the
 * run queries; not exported from the package.
 */
import type { Db } from "./index.ts";
import {
  isJobRunStuck,
  type JobLogLine,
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
 * Whether a value is a log line.
 * @param value Anything.
 * @returns True for an object with a time, level and message.
 */
function isLogLine(value: unknown): value is JobLogLine {
  if (value === null || typeof value !== "object") return false;
  const line = value as Record<string, unknown>;
  return (
    typeof line.at === "string" &&
    typeof line.message === "string" &&
    (line.level === "info" || line.level === "warn" || line.level === "error")
  );
}

/**
 * Parses a run's stored log.
 * @param json The database text.
 * @returns Its lines, skipping any that aren't log lines.
 */
export function parseJobLog(json: string): JobLogLine[] {
  try {
    const value: unknown = JSON.parse(json);
    return Array.isArray(value) ? value.filter((line) => isLogLine(line)) : [];
  } catch {
    return [];
  }
}

/** A job row as selected, joined with its requester. */
interface JobRunRow {
  id: string;
  kind: JobKind;
  status: JobStatus;
  trigger: JobTrigger;
  targetId: string | null;
  requestedById: string | null;
  requesterName: string | null;
  requesterEmail: string | null;
  importRunId: string | null;
  parentId: string | null;
  dedupKey: string;
  summary: string;
  error: string | null;
  queuedAt: string;
  startedAt: string | null;
  heartbeatAt: string | null;
  deadlineAt: string | null;
  cancelRequestedAt: string | null;
  finishedAt: string | null;
}

/**
 * The admin who requested a run, when the row names one.
 * @param row The selected row.
 * @returns The requester, or null.
 */
function requesterOf(row: JobRunRow): JobRun["requestedBy"] {
  return row.requestedById &&
    row.requesterName !== null &&
    row.requesterEmail !== null
    ? {
        id: row.requestedById,
        name: row.requesterName,
        email: row.requesterEmail,
      }
    : null;
}

/**
 * Shapes a joined job row into the shared API type.
 * @param row The selected row.
 * @param now The current time, to tell whether the run is stuck.
 * @returns The job run.
 */
export function toJobRun(row: JobRunRow, now = new Date()): JobRun {
  return {
    id: row.id,
    kind: row.kind,
    status: row.status,
    trigger: row.trigger,
    targetId: row.targetId,
    importRunId: row.importRunId,
    parentId: row.parentId,
    dedupKey: row.dedupKey,
    requestedBy: requesterOf(row),
    summary: parseSummary(row.summary),
    error: row.error,
    queuedAt: row.queuedAt,
    startedAt: row.startedAt,
    heartbeatAt: row.heartbeatAt,
    deadlineAt: row.deadlineAt,
    cancelRequestedAt: row.cancelRequestedAt,
    finishedAt: row.finishedAt,
    stuck: isJobRunStuck(
      { status: row.status, deadlineAt: row.deadlineAt },
      now,
    ),
  };
}

/**
 * The base select for runs, including the requesting admin.
 * @param db The database.
 * @returns A select query over job_run.
 */
export function selectJobRuns(db: Db) {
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
      "j.parent_id as parentId",
      "j.dedup_key as dedupKey",
      "j.summary",
      "j.error",
      "j.queued_at as queuedAt",
      "j.started_at as startedAt",
      "j.heartbeat_at as heartbeatAt",
      "j.deadline_at as deadlineAt",
      "j.cancel_requested_at as cancelRequestedAt",
      "j.finished_at as finishedAt",
    ]);
}
