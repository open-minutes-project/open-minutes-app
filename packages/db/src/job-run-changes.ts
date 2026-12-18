/**
 * An admin's changes to one job run from the Activity page (issue #144):
 * cancel, stop and mark failed, each with its audit event in one D1 batch.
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
