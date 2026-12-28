/**
 * Ending job runs from outside the work itself: an admin's cancel, stop and
 * mark failed from the Activity page (issue #144), each with its audit event
 * in one D1 batch, and the scheduler's clearing of a stuck run.
 */
import type { D1Database } from "@cloudflare/workers-types";
import { sql, type CompiledQuery } from "kysely";

import type { Actor } from "./audit.ts";
import type { Db } from "./index.ts";
import { ACTIVE_JOB_STATUSES } from "./job-run-types.ts";
import { newTypeId } from "./typeid.ts";

/** An admin's change to a run, for its audit event. */
interface RunChange {
  id: string;
  actor: Actor;
  at: string;
  action: string;
  before: Record<string, unknown>;
  after: Record<string, unknown>;
}

/**
 * Builds the audit insert for an admin's change to a run. It runs right
 * after the update in the same batch and writes only if that update changed
 * the row, so a run that moved on in the meantime gets no audit event
 * claiming the change.
 * @param db The database.
 * @param change The run, admin, time and change.
 * @returns The insert statement.
 */
function buildChangeAudit(db: Db, change: RunChange): CompiledQuery {
  return db
    .insertInto("audit_event")
    .columns([
      "id",
      "actor_id",
      "actor_role",
      "action",
      "target_id",
      "before",
      "after",
      "at",
    ])
    .expression(
      db
        .selectNoFrom((eb) => [
          eb.val(newTypeId("audit_event")).as("id"),
          eb.val(change.actor.id).as("actor_id"),
          eb.val(change.actor.role).as("actor_role"),
          eb.val(change.action).as("action"),
          eb.val(change.id).as("target_id"),
          eb.val(JSON.stringify(change.before)).as("before"),
          eb.val(JSON.stringify(change.after)).as("after"),
          eb.val(change.at).as("at"),
        ])
        .where(sql<number>`changes()`, ">", 0),
    )
    .compile();
}

/**
 * Runs a run update and its audit event in one D1 batch.
 * @param d1 The D1 binding.
 * @param update The update.
 * @param audit The audit insert.
 * @returns Whether the update changed the row.
 */
async function changeRun(
  d1: D1Database,
  update: CompiledQuery,
  audit: CompiledQuery,
): Promise<boolean> {
  const results = await d1.batch(
    [update, audit].map((s) =>
      d1.prepare(s.sql).bind(...(s.parameters as unknown[])),
    ),
  );
  return (results[0]?.meta.changes ?? 0) > 0;
}

/** Who changes which run, and when. */
interface RunActionInput {
  id: string;
  actor: Actor;
  at: string;
}

/**
 * Cancels a queued run so the queue consumer skips it, with its audit event,
 * in one D1 batch. A run that has started or finished is left unchanged.
 * @param d1 The D1 binding.
 * @param db The database.
 * @param input The run, admin and time.
 * @returns Whether the run was cancelled.
 */
export async function cancelJobRun(
  d1: D1Database,
  db: Db,
  input: RunActionInput,
): Promise<boolean> {
  return await changeRun(
    d1,
    db
      .updateTable("job_run")
      .set({ status: "cancelled", finished_at: input.at })
      .where("id", "=", input.id)
      .where("status", "=", "queued")
      .compile(),
    buildChangeAudit(db, {
      ...input,
      action: "job_run.cancel",
      before: { status: "queued" },
      after: { status: "cancelled" },
    }),
  );
}

/**
 * Asks a running import to stop. It checks between meetings, stops before
 * the next one, and ends as cancelled.
 * @param d1 The D1 binding.
 * @param db The database.
 * @param input The run, admin and time.
 * @returns Whether the request was recorded.
 */
export async function requestJobRunCancel(
  d1: D1Database,
  db: Db,
  input: RunActionInput,
): Promise<boolean> {
  return await changeRun(
    d1,
    db
      .updateTable("job_run")
      .set({ cancel_requested_at: input.at })
      .where("id", "=", input.id)
      .where("status", "=", "running")
      .where("cancel_requested_at", "is", null)
      .compile(),
    buildChangeAudit(db, {
      ...input,
      action: "job_run.cancel_request",
      before: { status: "running" },
      after: { status: "running", cancelRequested: true },
    }),
  );
}

/** The error a stuck run gets when an admin marks it failed. */
export const MARKED_FAILED_ERROR =
  "Marked failed by an admin: it stopped reporting progress.";

/**
 * Fails a stuck run: one still queued or running, but past its deadline. A
 * run that reported again in the meantime is left unchanged.
 * @param d1 The D1 binding.
 * @param db The database.
 * @param input The run, admin and time.
 * @returns Whether the run was marked failed.
 */
export async function markJobRunFailed(
  d1: D1Database,
  db: Db,
  input: RunActionInput,
): Promise<boolean> {
  return await changeRun(
    d1,
    db
      .updateTable("job_run")
      .set({
        status: "failed",
        error: MARKED_FAILED_ERROR,
        finished_at: input.at,
      })
      .where("id", "=", input.id)
      .where("status", "in", ACTIVE_JOB_STATUSES)
      .where("deadline_at", "<", input.at)
      .compile(),
    buildChangeAudit(db, {
      ...input,
      action: "job_run.mark_failed",
      before: { stuck: true },
      after: { status: "failed" },
    }),
  );
}

/** The error a stuck run gets when the scheduler clears it. */
export const STUCK_RUN_ERROR =
  "Stopped reporting progress, so the scheduler marked it failed to run this work again.";

/**
 * Fails the run holding a deduplication key if it's stuck, so one that died
 * can't block the same work for good. One still reporting is left alone, and
 * so is one that waits on purpose (it has no deadline).
 * @param db The database.
 * @param dedupKey The key.
 * @param at The time, ISO 8601.
 * @returns Whether a run was failed.
 */
export async function failStuckJobRun(
  db: Db,
  dedupKey: string,
  at: string,
): Promise<boolean> {
  const result = await db
    .updateTable("job_run")
    .set({ status: "failed", error: STUCK_RUN_ERROR, finished_at: at })
    .where("dedup_key", "=", dedupKey)
    .where("status", "in", ACTIVE_JOB_STATUSES)
    .where("deadline_at", "<", at)
    .executeTakeFirst();
  return Number(result.numUpdatedRows) > 0;
}
