/**
 * Maps the ingest pipeline's domain summaries onto durable job runs. The
 * domain tables keep the detailed state; a job run gets the aggregate
 * outcome, a readable error, and (for imports) the resulting import run ID.
 */
import { completeJobRun, failJobRun, type Db, type JobSummary } from "@pma/db";

import { retryD1 } from "./d1-retry.ts";
import type { LinkCheckSummary } from "./links.ts";
import type { TranscriptsSummary } from "./transcripts-run.ts";

/**
 * Describes an error for a job's readable error column.
 * @param error Anything thrown.
 * @returns Its message.
 */
function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** The aggregate result of a transcript-work scan. */
export interface TranscriptScanOutcome {
  status: "succeeded" | "partial";
  summary: JobSummary;
  error: string | null;
}

/**
 * Decides whether a completed transcript scan had individual failures.
 * @param summary What the scan did.
 * @returns Its job status, aggregate summary and readable error.
 */
export function transcriptScanOutcome(
  summary: TranscriptsSummary,
): TranscriptScanOutcome {
  const errors: string[] = [];
  if (summary.failed > 0) {
    errors.push(
      summary.failed +
        " caption lookup" +
        (summary.failed === 1 ? "" : "s") +
        " failed",
    );
  }
  if (typeof summary.recordings === "string") {
    errors.push("Recording channel check failed: " + summary.recordings);
  } else if (summary.recordings.failed > 0) {
    errors.push(
      summary.recordings.failed +
        " recording channel" +
        (summary.recordings.failed === 1 ? "" : "s") +
        " failed",
    );
  }
  if (typeof summary.backfill === "string") {
    errors.push("Recordings backfill failed: " + summary.backfill);
  }
  return {
    status: errors.length > 0 ? "partial" : "succeeded",
    summary: {
      captions: {
        checked: summary.checked,
        imported: summary.imported,
        failed: summary.failed,
      },
      whisper: {
        started: summary.started,
        paused: summary.paused,
      },
      recordings: summary.recordings,
      backfill: summary.backfill,
    },
    error: errors.length > 0 ? errors.join("; ") : null,
  };
}

/**
 * Records a transcript scan's outcome on its job run.
 * @param db The database.
 * @param jobRunId The job run.
 * @param summary What the scan did.
 * @param at When the scan finished.
 * @returns Nothing.
 */
export async function finishTranscriptScanJobRun(
  db: Db,
  jobRunId: string,
  summary: TranscriptsSummary,
  at: string,
): Promise<void> {
  const outcome = transcriptScanOutcome(summary);
  await completeJobRun(db, jobRunId, {
    status: outcome.status,
    summary: outcome.summary,
    error: outcome.error,
    at,
  });
}

/** The aggregate result of a link-check scan. */
export interface LinkCheckOutcome {
  status: "succeeded" | "partial";
  summary: JobSummary;
  error: string | null;
}

/**
 * Decides whether a completed link check had individual failures.
 * @param summary What the scan did.
 * @returns Its job status, aggregate summary and readable error.
 */
export function linkCheckOutcome(summary: LinkCheckSummary): LinkCheckOutcome {
  const errors = summary.errors
    .map((error) => error.url + ": " + error.message)
    .join("; ");
  return {
    status: summary.errors.length > 0 ? "partial" : "succeeded",
    summary: {
      checked: summary.checked,
      broken: summary.broken,
      archived: summary.archived,
      saveRequests: summary.saveRequests,
      errorCount: summary.errors.length,
      errors: summary.errors,
    },
    error: errors.length > 0 ? errors : null,
  };
}

/**
 * Records a link check's outcome on its job run.
 * @param db The database.
 * @param jobRunId The job run.
 * @param summary What the link check did.
 * @param at When it finished.
 * @returns Nothing.
 */
export async function finishLinkCheckJobRun(
  db: Db,
  jobRunId: string,
  summary: LinkCheckSummary,
  at: string,
): Promise<void> {
  const outcome = linkCheckOutcome(summary);
  await completeJobRun(db, jobRunId, {
    status: outcome.status,
    summary: outcome.summary,
    error: outcome.error,
    at,
  });
}

/**
 * Records a thrown failure on a job run, keeping any existing terminal row.
 * The error that ended the run may be D1's own, so the write is retried.
 * @param db The database.
 * @param jobRunId The job run.
 * @param error What went wrong.
 * @param at When it failed.
 * @returns Nothing.
 */
export async function failJobRunFromError(
  db: Db,
  jobRunId: string,
  error: unknown,
  at: string,
): Promise<void> {
  await retryD1(() => failJobRun(db, jobRunId, { error: message(error), at }));
}
