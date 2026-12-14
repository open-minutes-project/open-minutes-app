/** Maps an import pipeline outcome onto its durable job run. */
import { completeJobRun, failJobRun, type Db, type JobSummary } from "@pma/db";

import type { ImportSummary } from "./run-record.ts";

/**
 * Joins import errors into one readable line.
 * @param summary The import outcome.
 * @returns The error text, or null when there were no errors.
 */
function importJobError(summary: ImportSummary): string | null {
  if (summary.errors.length === 0) return null;
  return summary.errors
    .map((error) =>
      error.ref ? error.ref + ": " + error.message : error.message,
    )
    .join("; ");
}

/**
 * Records an import's terminal outcome on its job run.
 * @param db The database.
 * @param jobRunId The job run.
 * @param summary The import outcome.
 * @param at When the import finished.
 * @returns Nothing.
 */
export async function finishImportJobRun(
  db: Db,
  jobRunId: string,
  summary: ImportSummary,
  at: string,
): Promise<void> {
  const aggregate: JobSummary = {
    runId: summary.runId,
    status: summary.status,
    meetingsListed: summary.meetingsListed,
    meetingsCreated: summary.meetingsCreated,
    meetingsUpdated: summary.meetingsUpdated,
    meetingsFailed: summary.meetingsFailed,
    meetingsSkipped: summary.meetingsSkipped,
    meetingsDeferred: summary.meetingsDeferred,
    versionsAdded: summary.versionsAdded,
    errors: summary.errors,
  };
  if (summary.status === "succeeded" || summary.status === "partial") {
    await completeJobRun(db, jobRunId, {
      status: summary.status,
      summary: aggregate,
      error: importJobError(summary),
      importRunId: summary.runId,
      at,
    });
    return;
  }
  await failJobRun(db, jobRunId, {
    error: importJobError(summary) ?? "The import did not finish",
    summary: aggregate,
    importRunId: summary.runId,
    at,
  });
}
