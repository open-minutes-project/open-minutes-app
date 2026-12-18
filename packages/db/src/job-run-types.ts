/** Shared types and deduplication keys for durable background job runs. */
import type { Actor } from "./audit.ts";
import type { JobKind, JobStatus, JobTrigger } from "./schema-imports.ts";

/** A JSON object stored with a run as its aggregate outcome. */
export type JobSummary = Record<string, unknown>;

/** A status that still has work waiting or in progress. */
export const ACTIVE_JOB_STATUSES: readonly JobStatus[] = ["queued", "running"];

/** A status after a run will never change again. A paused backfill is neither active nor terminal. */
export const TERMINAL_JOB_STATUSES: readonly JobStatus[] = [
  "succeeded",
  "partial",
  "failed",
  "cancelled",
];

/** How long a queued run may wait for the queue to start it. */
export const JOB_QUEUE_LIMIT_MS = 2 * 60 * 60_000;

/**
 * How long running work of each kind may go without reporting before it
 * counts as stuck. Imports report between meetings and stop at their
 * 10-minute time budget; Workflow steps can retry for about 40 minutes; a
 * backfill reports with each chunk, and the hourly cron restarts an idle one.
 */
export const JOB_QUIET_LIMIT_MS: Readonly<Record<JobKind, number>> = {
  import: 20 * 60_000,
  transcript_scan: 30 * 60_000,
  link_check: 30 * 60_000,
  transcription: 60 * 60_000,
  recording_match: 15 * 60_000,
  districtview_match: 15 * 60_000,
  caption_lookup: 20 * 60_000,
  wayback: 20 * 60_000,
  notices: 10 * 60_000,
  alerts: 10 * 60_000,
  backfill: 3 * 60 * 60_000,
};

/**
 * When running work next has to report.
 * @param kind The run's kind.
 * @param at Its latest report, ISO 8601.
 * @returns The deadline, ISO 8601.
 */
export function jobQuietDeadline(kind: JobKind, at: string): string {
  return new Date(Date.parse(at) + JOB_QUIET_LIMIT_MS[kind]).toISOString();
}

/**
 * When a queued run should have started.
 * @param queuedAt When it was queued, ISO 8601.
 * @param delaySeconds How long the queue holds its message first.
 * @returns The deadline, ISO 8601.
 */
export function jobQueueDeadline(queuedAt: string, delaySeconds = 0): string {
  return new Date(
    Date.parse(queuedAt) + delaySeconds * 1000 + JOB_QUEUE_LIMIT_MS,
  ).toISOString();
}

/**
 * Whether a run has gone quiet: still queued or running, but past the time
 * its next report was due.
 * @param run The run's status and deadline.
 * @param now The current time.
 * @returns True when it's stuck.
 */
export function isJobRunStuck(
  run: { status: JobStatus; deadlineAt: string | null },
  now: Date,
): boolean {
  return (
    ACTIVE_JOB_STATUSES.includes(run.status) &&
    run.deadlineAt !== null &&
    run.deadlineAt < now.toISOString()
  );
}

/** One line of a run's log. */
export interface JobLogLine {
  at: string;
  level: "info" | "warn" | "error";
  message: string;
}

/** The most log lines a run keeps; older ones are dropped. */
export const JOB_LOG_LIMIT = 200;

/** The key for the one active transcript scan at a time. */
export const TRANSCRIPT_SCAN_DEDUP_KEY = "transcript_scan";

/** The key for the one active link check at a time. */
export const LINK_CHECK_DEDUP_KEY = "link_check";

/**
 * The key for one source's active import.
 * @param sourceId The source.
 * @returns The deduplication key.
 */
export function jobDedupKeyForImport(sourceId: string): string {
  return "import:" + sourceId;
}

/**
 * The key for one backfill's active chunk. Separate from the source's import
 * key, so routine runs go on while a backfill is under way.
 * @param backfillId The backfill.
 * @returns The deduplication key.
 */
export function jobDedupKeyForBackfill(backfillId: string): string {
  return "backfill:" + backfillId;
}

/**
 * The key for one meeting's active targeted transcription.
 * @param meetingId The meeting.
 * @returns The deduplication key.
 */
export function jobDedupKeyForTranscription(meetingId: string): string {
  return "transcription:" + meetingId;
}

/**
 * The key for the one open run that stands for a whole backfill. Its chunks
 * are child runs under it.
 * @param backfillId The backfill.
 * @returns The deduplication key.
 */
export function jobDedupKeyForBackfillRun(backfillId: string): string {
  return "backfill_run:" + backfillId;
}

/**
 * The key for one recording's active scheduled transcription, started by the
 * transcript scan rather than for a single meeting.
 * @param youtubeId The recording's YouTube id.
 * @returns The deduplication key.
 */
export function jobDedupKeyForRecording(youtubeId: string): string {
  return "transcription:recording:" + youtubeId;
}

/** The admin who requested a manual run, as later pages need to show it. */
export interface JobRequester {
  id: string;
  name: string;
  email: string;
}

/** A parsed job run, as both Workers and admin APIs use it. */
export interface JobRun {
  id: string;
  kind: JobKind;
  status: JobStatus;
  trigger: JobTrigger;
  targetId: string | null;
  importRunId: string | null;
  /** The run this one is part of. */
  parentId: string | null;
  dedupKey: string;
  requestedBy: JobRequester | null;
  summary: JobSummary;
  error: string | null;
  queuedAt: string;
  startedAt: string | null;
  /** The work's last report. */
  heartbeatAt: string | null;
  /** When the next report is due; null while it waits on purpose. */
  deadlineAt: string | null;
  /** When an admin asked the running work to stop. */
  cancelRequestedAt: string | null;
  finishedAt: string | null;
  /** Still active but past its deadline, as of when it was read. */
  stuck: boolean;
}

/** What is needed to create a run. */
export interface NewJobRun {
  kind: JobKind;
  trigger: JobTrigger;
  targetId?: string | null;
  /** Required for a manual run; omitted for scheduled work. */
  requestedBy?: Actor | null;
  importRunId?: string | null;
  dedupKey: string;
  summary?: JobSummary;
  queuedAt: string;
  /** Defaults to queued. Direct cron work can start as running. */
  status?: "queued" | "running";
  startedAt?: string | null;
  /** The failed or partial run an admin retried with this one. */
  retryOf?: string | null;
  /** The run this one is part of. */
  parentId?: string | null;
  /** How long the queue holds the message first, for the queue deadline. */
  delaySeconds?: number;
  /**
   * Overrides the deadline. Null for work that waits on purpose, such as a
   * transcription waiting for a worker to claim it.
   */
  deadlineAt?: string | null;
}

/** What completing a running job needs. */
export interface CompleteJobRun {
  status: "succeeded" | "partial";
  summary?: JobSummary;
  error?: string | null;
  importRunId?: string | null;
  /** Lines to add to the run's log. */
  log?: JobLogLine[];
  at: string;
}

/** What failing a queued or running job needs. */
export interface FailJobRun {
  error: string;
  summary?: JobSummary;
  importRunId?: string | null;
  /** Lines to add to the run's log. */
  log?: JobLogLine[];
  at: string;
}

/** The result of trying to claim a run from the queue. */
export type JobClaim = "claimed" | "running" | "terminal" | "missing";

/** The error thrown when an equivalent job is still active. */
export class ActiveJobRunError extends Error {
  /** The deduplication key that was already active. */
  readonly dedupKey: string;

  /**
   * Builds the conflict error.
   * @param dedupKey The key that already has a queued or running run.
   */
  constructor(dedupKey: string) {
    super("An equivalent job is already queued or running");
    this.name = "ActiveJobRunError";
    this.dedupKey = dedupKey;
  }
}

/**
 * Whether an error is the active-key unique constraint.
 * @param error Anything thrown by D1.
 * @returns True for a duplicate active job run.
 */
export function isActiveJobRunConflict(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return /UNIQUE constraint failed: job_run\.dedup_key/iu.test(message);
}
