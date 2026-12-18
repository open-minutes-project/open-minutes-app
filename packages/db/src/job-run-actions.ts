/**
 * What an admin can do to one job run from the Activity page (issue #144),
 * and the rules for when each action applies. Every change is audited.
 */
import type { D1Database } from "@cloudflare/workers-types";
import { sql, type CompiledQuery } from "kysely";

import type { Actor } from "./audit.ts";
import type { Db } from "./index.ts";
import {
  jobDedupKeyForImport,
  jobDedupKeyForTranscription,
  LINK_CHECK_DEDUP_KEY,
  TRANSCRIPT_SCAN_DEDUP_KEY,
  type JobRun,
} from "./job-run-types.ts";
import { newTypeId } from "./typeid.ts";

/** Why an action isn't offered for a run, or null when it is. */
export interface JobRunActions {
  /** Why Retry isn't available, or null when it is. */
  retry: string | null;
  /** Why Cancel isn't available, or null when it is. */
  cancel: string | null;
}

/**
 * The backfill a run is a chunk of, read from its summary.
 * @param run The run.
 * @returns The backfill ID, or null for any other run.
 */
export function backfillIdOfRun(run: Pick<JobRun, "summary">): string | null {
  const id = run.summary.backfillId;
  return typeof id === "string" && id !== "" ? id : null;
}

/**
 * Decides which actions an admin may take on a run. A backfill's chunks are
 * left to the backfill's own controls, which queue the next chunk and keep
 * its place.
 * @param run The run.
 * @returns For each action, null when it applies or the reason it doesn't.
 */
export function jobRunActions(
  run: Pick<JobRun, "kind" | "status" | "targetId" | "summary">,
): JobRunActions {
  if (backfillIdOfRun(run)) {
    const reason =
      "This run is one chunk of a backfill. Pause, resume or cancel the backfill on its source's page.";
    return { retry: reason, cancel: reason };
  }
  const needsTarget =
    (run.kind === "import" || run.kind === "transcription") && !run.targetId;
  let retry: string | null = null;
  if (needsTarget) retry = "This run has no target to run again.";
  else if (run.status !== "failed" && run.status !== "partial") {
    retry = "Only a failed or partly failed run can be retried.";
  }
  const cancel =
    run.status === "queued"
      ? null
      : run.status === "running"
        ? "This run has already started. Work that has started can't be cancelled yet."
        : "This run has already finished.";
  return { retry, cancel };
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

/**
 * Builds the audit insert for a cancel. It runs right after the update in the
 * same batch and writes only if that update changed the row, so a run that
 * started in the meantime gets no audit event claiming it was cancelled.
 * @param db The database.
 * @param input The run, admin and time.
 * @param input.id The run.
 * @param input.actor The admin.
 * @param input.at When, ISO 8601.
 * @returns The insert statement.
 */
function buildCancelAudit(
  db: Db,
  input: { id: string; actor: Actor; at: string },
): CompiledQuery {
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
          eb.val(input.actor.id).as("actor_id"),
          eb.val(input.actor.role).as("actor_role"),
          eb.val("job_run.cancel").as("action"),
          eb.val(input.id).as("target_id"),
          eb.val(JSON.stringify({ status: "queued" })).as("before"),
          eb.val(JSON.stringify({ status: "cancelled" })).as("after"),
          eb.val(input.at).as("at"),
        ])
        .where(sql<number>`changes()`, ">", 0),
    )
    .compile();
}

/**
 * Cancels a queued run so the queue consumer skips it, with its audit event,
 * in one D1 batch. A run that has started or finished is left unchanged.
 * @param d1 The D1 binding.
 * @param db The database.
 * @param input The run, admin and time.
 * @param input.id The run.
 * @param input.actor The admin.
 * @param input.at When, ISO 8601.
 * @returns Whether the run was cancelled.
 */
export async function cancelJobRun(
  d1: D1Database,
  db: Db,
  input: { id: string; actor: Actor; at: string },
): Promise<boolean> {
  const statements: CompiledQuery[] = [
    db
      .updateTable("job_run")
      .set({ status: "cancelled", finished_at: input.at })
      .where("id", "=", input.id)
      .where("status", "=", "queued")
      .compile(),
    buildCancelAudit(db, input),
  ];
  const results = await d1.batch(
    statements.map((s) =>
      d1.prepare(s.sql).bind(...(s.parameters as unknown[])),
    ),
  );
  return (results[0]?.meta.changes ?? 0) > 0;
}
