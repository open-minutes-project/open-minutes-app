/**
 * What an admin can do to one job run from the Activity page (issue #144),
 * and the rules for when each action applies. The changes themselves, each
 * audited, are in job-run-changes.ts.
 */
import {
  ACTIVE_JOB_STATUSES,
  jobDedupKeyForImport,
  jobDedupKeyForTranscription,
  LINK_CHECK_DEDUP_KEY,
  TRANSCRIPT_SCAN_DEDUP_KEY,
  type JobRun,
} from "./job-run-types.ts";
import type { JobKind } from "./schema-imports.ts";

/** Why an action isn't offered for a run, or null when it is. */
export interface JobRunActions {
  /** Why Retry isn't available, or null when it is. */
  retry: string | null;
  /** Why Cancel isn't available, or null when it is. */
  cancel: string | null;
  /** Why Mark failed isn't available, or null when it is. */
  markFailed: string | null;
}

/** The kinds an admin can queue again on their own. */
const RETRYABLE_KINDS: ReadonlySet<JobKind> = new Set<JobKind>([
  "import",
  "transcription",
  "transcript_scan",
  "link_check",
]);

/**
 * The backfill a run is a chunk of, or the backfill's own run, read from
 * its summary.
 * @param run The run.
 * @returns The backfill ID, or null for any other run.
 */
export function backfillIdOfRun(run: Pick<JobRun, "summary">): string | null {
  const id = run.summary.backfillId;
  return typeof id === "string" && id !== "" ? id : null;
}

/** Why a backfill's runs are left to the backfill's own controls. */
const BACKFILL_REASON =
  "This run belongs to a backfill. Pause, resume or cancel the backfill on its source's page.";

/**
 * Decides whether Retry applies.
 * @param run The run.
 * @returns Null when it does, or why not.
 */
function retryReason(
  run: Pick<JobRun, "kind" | "status" | "targetId" | "parentId">,
): string | null {
  if (run.parentId || !RETRYABLE_KINDS.has(run.kind)) {
    return "This run is part of another run. Retry that run instead.";
  }
  if (
    (run.kind === "import" || run.kind === "transcription") &&
    !run.targetId
  ) {
    return "This run has no target to run again.";
  }
  if (run.status !== "failed" && run.status !== "partial") {
    return "Only a failed or partly failed run can be retried.";
  }
  return null;
}

/**
 * Decides whether Cancel applies: a queued run, or a running import, which
 * checks for a stop between meetings.
 * @param run The run.
 * @returns Null when it does, or why not.
 */
function cancelReason(
  run: Pick<JobRun, "kind" | "status" | "cancelRequestedAt">,
): string | null {
  if (run.status === "queued") return null;
  if (run.status !== "running") return "This run has already finished.";
  if (run.kind !== "import") {
    return "This work can't be stopped once it has started.";
  }
  return run.cancelRequestedAt
    ? "A stop has been requested. The import stops after the meeting in progress."
    : null;
}

/**
 * Decides which actions an admin may take on a run. A backfill's runs are
 * left to the backfill's own controls, which queue the next chunk and keep
 * its place; any stuck run can be marked failed.
 * @param run The run.
 * @returns For each action, null when it applies or the reason it doesn't.
 */
export function jobRunActions(
  run: Pick<
    JobRun,
    | "kind"
    | "status"
    | "targetId"
    | "summary"
    | "parentId"
    | "cancelRequestedAt"
    | "stuck"
  >,
): JobRunActions {
  let markFailed: string | null = null;
  if (!ACTIVE_JOB_STATUSES.includes(run.status)) {
    markFailed =
      run.status === "paused"
        ? "A paused backfill isn't expected to report."
        : "This run has already finished.";
  } else if (!run.stuck) {
    markFailed =
      "This run is still reporting progress. Mark failed is for a run that has stopped reporting.";
  }
  if (backfillIdOfRun(run)) {
    return { retry: BACKFILL_REASON, cancel: BACKFILL_REASON, markFailed };
  }
  return { retry: retryReason(run), cancel: cancelReason(run), markFailed };
}

/** Why Retry isn't offered while the same work is already active. */
export const RETRY_ALREADY_ACTIVE =
  "The same work is already queued or running. Open Activity to see it.";

/**
 * The deduplication key a retry of a run would queue under, so the page can
 * tell when the same work is already active.
 * @param run The run.
 * @returns The key, or null when the run has no target to retry.
 */
export function retryDedupKey(
  run: Pick<JobRun, "kind" | "targetId">,
): string | null {
  switch (run.kind) {
    case "import":
      return run.targetId ? jobDedupKeyForImport(run.targetId) : null;
    case "transcription":
      return run.targetId ? jobDedupKeyForTranscription(run.targetId) : null;
    case "link_check":
      return LINK_CHECK_DEDUP_KEY;
    default:
      return TRANSCRIPT_SCAN_DEDUP_KEY;
  }
}
