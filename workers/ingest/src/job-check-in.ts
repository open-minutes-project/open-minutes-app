/**
 * Lets long work report that it's still alive, so its run isn't shown as
 * stuck, and learn when an admin has asked it to stop (issue #144).
 */
import { heartbeatJobRun, type Db } from "@pma/db";

/** How often long work reports in, at most. */
export const CHECK_IN_INTERVAL_MS = 30_000;

/**
 * Reports in when it's been a while; says whether to stop.
 * @returns True when an admin asked the run to stop.
 */
export type CheckIn = () => Promise<boolean>;

/**
 * Makes a check-in for a run, which reports at most once per interval.
 * Without a run, or when reporting fails, the work carries on.
 * @param db The database.
 * @param jobRunId The run, if any.
 * @param now The clock.
 * @param intervalMs How often to report, at most.
 * @returns The check-in.
 */
export function jobCheckIn(
  db: Db,
  jobRunId: string | undefined,
  now: () => Date,
  intervalMs = CHECK_IN_INTERVAL_MS,
): CheckIn {
  let last = now().getTime();
  let stop = false;
  return async () => {
    if (!jobRunId || stop) return stop;
    const at = now();
    if (at.getTime() - last < intervalMs) return false;
    last = at.getTime();
    try {
      const result = await heartbeatJobRun(db, jobRunId, at.toISOString());
      stop = result?.cancelRequested ?? false;
    } catch (error) {
      console.error("Reporting progress failed", jobRunId, error);
    }
    return stop;
  };
}
