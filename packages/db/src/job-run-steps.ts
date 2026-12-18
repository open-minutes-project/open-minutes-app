/**
 * Child job runs (issue #144): the parts of a larger run, such as a
 * transcript scan's caption lookups or an import's subscriber notices. Each
 * part gets its own running row under its parent, so Activity shows its
 * status, timing, outcome and log, and starting one tells the parent's
 * deadline the work is still alive.
 */
import type { Db } from "./index.ts";
import { heartbeatJobRun } from "./job-run-progress.ts";
import {
  isActiveJobRunConflict,
  jobQuietDeadline,
  type JobLogLine,
  type JobSummary,
} from "./job-run-types.ts";
import { completeJobRun, failJobRun } from "./job-runs.ts";
import type { JobKind } from "./schema-imports.ts";
import { newTypeId } from "./typeid.ts";

/** A part of a larger run. */
export interface JobStep {
  kind: JobKind;
  /** The run it's part of. */
  parentId: string;
  targetId?: string | null;
  /** Defaults to the kind and parent, one of each kind per parent. */
  dedupKey?: string;
  summary?: JobSummary;
  /**
   * Starts it queued with no deadline, for work handed to someone else to
   * pick up, such as a transcription worker.
   */
  waiting?: boolean;
}

/** How a part ended. */
export interface JobStepOutcome {
  status: "succeeded" | "partial" | "failed";
  summary: JobSummary;
  /** A readable reason for a partial or failed part. */
  error: string | null;
  log?: JobLogLine[];
}

/**
 * Describes an error for a run's error column.
 * @param error Anything thrown.
 * @returns Its message.
 */
function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * Starts a child run under its parent, with the parent's trigger and
 * requesting admin: running, or queued when it waits for someone else. The
 * parent gets a heartbeat.
 * @param db The database.
 * @param step The part.
 * @param at The time, ISO 8601.
 * @returns The child's ID, or null when the parent is gone or the same part
 *   is already active.
 */
export async function startJobStep(
  db: Db,
  step: JobStep,
  at: string,
): Promise<string | null> {
  const parent = await db
    .selectFrom("job_run")
    .select(["trigger", "requested_by"])
    .where("id", "=", step.parentId)
    .executeTakeFirst();
  if (!parent) return null;
  const id = newTypeId("job_run");
  try {
    await db
      .insertInto("job_run")
      .values({
        id,
        kind: step.kind,
        status: step.waiting ? "queued" : "running",
        trigger: parent.trigger,
        target_id: step.targetId ?? null,
        requested_by: parent.requested_by,
        import_run_id: null,
        parent_id: step.parentId,
        dedup_key: step.dedupKey ?? `${step.kind}:${step.parentId}`,
        summary: JSON.stringify(step.summary ?? {}),
        error: null,
        queued_at: at,
        started_at: step.waiting ? null : at,
        heartbeat_at: at,
        deadline_at: step.waiting ? null : jobQuietDeadline(step.kind, at),
        finished_at: null,
      })
      .execute();
  } catch (error) {
    if (isActiveJobRunConflict(error)) return null;
    throw error;
  }
  await heartbeatJobRun(db, step.parentId, at);
  return id;
}

/**
 * Records how a child run ended.
 * @param db The database.
 * @param id The child run.
 * @param outcome How it ended.
 * @param at The time, ISO 8601.
 * @returns Nothing.
 */
export async function finishJobStep(
  db: Db,
  id: string,
  outcome: JobStepOutcome,
  at: string,
): Promise<void> {
  if (outcome.status === "failed") {
    await failJobRun(db, id, {
      error: outcome.error ?? "Failed",
      summary: outcome.summary,
      ...(outcome.log ? { log: outcome.log } : {}),
      at,
    });
    return;
  }
  await completeJobRun(db, id, {
    status: outcome.status,
    summary: outcome.summary,
    error: outcome.error,
    ...(outcome.log ? { log: outcome.log } : {}),
    at,
  });
}

/**
 * Runs a part of a larger run as its own child run. Without a parent, or
 * when the child can't be recorded, the work still runs. A thrown error
 * fails the child and is thrown again.
 * @param db The database.
 * @param step The part, or null to run it untracked.
 * @param now The clock.
 * @param work The work.
 * @param outcome Describes the work's result.
 * @returns The work's result.
 */
export async function trackJobStep<T>(
  db: Db,
  step: JobStep | null,
  now: () => Date,
  work: (stepId: string | null) => Promise<T>,
  outcome: (result: T) => JobStepOutcome,
): Promise<T> {
  const id = step
    ? await startJobStep(db, step, now().toISOString()).catch(
        (error: unknown) => {
          console.error("Recording a job step failed", step.kind, error);
          return null;
        },
      )
    : null;
  let result: T;
  try {
    result = await work(id);
  } catch (error) {
    if (id) {
      await failJobRun(db, id, {
        error: message(error),
        at: now().toISOString(),
      });
    }
    throw error;
  }
  if (id) await finishJobStep(db, id, outcome(result), now().toISOString());
  return result;
}
