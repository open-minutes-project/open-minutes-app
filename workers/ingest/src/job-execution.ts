/**
 * Runs one queued job after claiming its durable row. A terminal or missing
 * run is acknowledged without redoing work; an interrupted running run can
 * be resumed when the queue delivers the message again.
 */
import { claimJobRun, type Db } from "@pma/db";

import { failJobRunFromError } from "./job-runs.ts";

/**
 * Executes one unit of work for a queued job run.
 * @param db The database.
 * @param jobRunId The job run.
 * @param now The clock.
 * @param work The work to run.
 * @param finish Records the work's outcome on the job run.
 * @returns The work's result, or null when the run was already terminal or missing.
 */
export async function executeClaimedJob<T>(
  db: Db,
  jobRunId: string,
  now: () => Date,
  work: () => Promise<T>,
  finish: (result: T, at: string) => Promise<void>,
): Promise<T | null> {
  const claim = await claimJobRun(db, jobRunId, now().toISOString());
  if (claim === "terminal" || claim === "missing") return null;
  try {
    const result = await work();
    await finish(result, now().toISOString());
    return result;
  } catch (error) {
    await failJobRunFromError(db, jobRunId, error, now().toISOString());
    throw error;
  }
}
