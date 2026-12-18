/**
 * How running work reports progress on its job run (issue #144): heartbeats
 * that push its deadline back, log lines, and the check for an admin's
 * request to stop. A run that misses its deadline shows as stuck.
 */
import type { Db } from "./index.ts";
import { parseJobLog } from "./job-run-rows.ts";
import {
  JOB_LOG_LIMIT,
  jobQuietDeadline,
  type JobLogLine,
} from "./job-run-types.ts";

/** The longest log message kept; longer ones are cut. */
const LOG_MESSAGE_LIMIT = 500;

/**
 * Adds lines to a stored log, keeping the newest JOB_LOG_LIMIT.
 * @param stored The run's stored log, as JSON.
 * @param lines The new lines.
 * @returns The new log, as JSON.
 */
export function appendJobLog(
  stored: string,
  lines: readonly JobLogLine[],
): string {
  const added = lines.map((line) => ({
    ...line,
    message: line.message.slice(0, LOG_MESSAGE_LIMIT),
  }));
  return JSON.stringify(
    [...parseJobLog(stored), ...added].slice(-JOB_LOG_LIMIT),
  );
}

/**
 * Builds the log column update for new lines, reading the current log.
 * @param db The database.
 * @param id The run.
 * @param lines The new lines, if any.
 * @returns An update fragment; empty when there are no lines.
 */
export async function mergeJobLog(
  db: Db,
  id: string,
  lines: readonly JobLogLine[] | undefined,
): Promise<{ log?: string }> {
  if (!lines?.length) return {};
  const row = await db
    .selectFrom("job_run")
    .select("log")
    .where("id", "=", id)
    .executeTakeFirst();
  return { log: appendJobLog(row?.log ?? "[]", lines) };
}

/**
 * Adds lines to a run's log.
 * @param db The database.
 * @param id The run.
 * @param lines The new lines.
 * @returns Nothing.
 */
export async function appendJobRunLog(
  db: Db,
  id: string,
  lines: readonly JobLogLine[],
): Promise<void> {
  const log = await mergeJobLog(db, id, lines);
  if (log.log === undefined) return;
  await db.updateTable("job_run").set(log).where("id", "=", id).execute();
}

/** What a heartbeat tells the work. */
export interface JobCheckIn {
  /** Whether an admin asked the work to stop. */
  cancelRequested: boolean;
}

/**
 * Records that running work is still alive and moves its deadline: by
 * default its kind's quiet limit from now, or a given time, such as a
 * transcription worker's lease end.
 * @param db The database.
 * @param id The run.
 * @param at The time, ISO 8601.
 * @param deadlineAt When the next report is due, if not the kind's default.
 * @returns Whether to stop, or null when the run isn't running.
 */
export async function heartbeatJobRun(
  db: Db,
  id: string,
  at: string,
  deadlineAt?: string,
): Promise<JobCheckIn | null> {
  const run = await db
    .selectFrom("job_run")
    .select(["kind", "cancel_requested_at"])
    .where("id", "=", id)
    .where("status", "=", "running")
    .executeTakeFirst();
  if (!run) return null;
  await db
    .updateTable("job_run")
    .set({
      heartbeat_at: at,
      deadline_at: deadlineAt ?? jobQuietDeadline(run.kind, at),
    })
    .where("id", "=", id)
    .where("status", "=", "running")
    .execute();
  return { cancelRequested: run.cancel_requested_at !== null };
}

/**
 * Marks an active run as waiting on purpose, such as a transcription queued
 * for a worker to claim, so it isn't counted as stuck while it waits.
 * @param db The database.
 * @param id The run.
 * @param at The time, ISO 8601.
 * @returns Nothing.
 */
export async function waitJobRun(
  db: Db,
  id: string,
  at: string,
): Promise<void> {
  await db
    .updateTable("job_run")
    .set({ heartbeat_at: at, deadline_at: null })
    .where("id", "=", id)
    .where("status", "in", ["queued", "running"])
    .execute();
}
