/** Shared types and deduplication keys for durable background job runs. */
import type { Actor } from "./audit.ts";
import type { JobKind, JobStatus, JobTrigger } from "./schema-imports.ts";

/** A JSON object stored with a run as its aggregate outcome. */
export type JobSummary = Record<string, unknown>;

/** A status that still has work waiting or in progress. */
export const ACTIVE_JOB_STATUSES: readonly JobStatus[] = ["queued", "running"];

/** A status after a run will never change again. */
export const TERMINAL_JOB_STATUSES: readonly JobStatus[] = [
  "succeeded",
  "partial",
  "failed",
  "cancelled",
];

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
  dedupKey: string;
  requestedBy: JobRequester | null;
  summary: JobSummary;
  error: string | null;
  queuedAt: string;
  startedAt: string | null;
  finishedAt: string | null;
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
}

/** What completing a running job needs. */
export interface CompleteJobRun {
  status: "succeeded" | "partial";
  summary?: JobSummary;
  error?: string | null;
  importRunId?: string | null;
  at: string;
}

/** What failing a queued or running job needs. */
export interface FailJobRun {
  error: string;
  summary?: JobSummary;
  importRunId?: string | null;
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
