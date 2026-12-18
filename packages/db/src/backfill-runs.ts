/**
 * A backfill's own job run (issue #144): one `backfill` row that stays open
 * while the backfill is active or paused, with each chunk's import as a
 * child. It follows the backfill's status, so Activity shows a backfill as
 * running, paused, done, failed or cancelled, and as stuck when no chunk has
 * reported for a while. A failed backfill that an admin resumes gets a new
 * row, since a finished run never changes again.
 */
import type { Selectable } from "kysely";

import type { Db } from "./index.ts";
import { appendJobRunLog } from "./job-run-progress.ts";
import {
  jobDedupKeyForBackfillRun,
  jobQuietDeadline,
} from "./job-run-types.ts";
import type { BackfillStatus, SourceBackfillTable } from "./schema-imports.ts";
import { newTypeId } from "./typeid.ts";

type Backfill = Selectable<SourceBackfillTable>;

/**
 * The backfill's progress, as its run's summary.
 * @param b The backfill.
 * @returns The summary.
 */
function backfillSummary(b: Backfill): string {
  return JSON.stringify({
    backfillId: b.id,
    from: b.range_from,
    to: b.range_to,
    cursor: b.cursor,
    chunksDone: b.chunks_done,
    meetingsCreated: b.meetings_created,
    meetingsUpdated: b.meetings_updated,
    meetingsFailed: b.meetings_failed,
  });
}

/**
 * Finds the backfill's open run, running or paused.
 * @param db The database.
 * @param backfillId The backfill.
 * @returns Its ID and status, or undefined.
 */
async function openBackfillRun(db: Db, backfillId: string) {
  return await db
    .selectFrom("job_run")
    .select(["id", "status"])
    .where("dedup_key", "=", jobDedupKeyForBackfillRun(backfillId))
    .where("status", "in", ["running", "paused"])
    .orderBy("queued_at", "desc")
    .executeTakeFirst();
}

/**
 * Opens a running run for an active backfill.
 * @param db The database.
 * @param b The backfill.
 * @param at The time, ISO 8601.
 * @returns The new run's ID.
 */
async function openRun(db: Db, b: Backfill, at: string): Promise<string> {
  const id = newTypeId("job_run");
  await db
    .insertInto("job_run")
    .values({
      id,
      kind: "backfill",
      status: "running",
      // The admin's start is already audited as source.backfill.start.
      trigger: b.requested_by ? "manual" : "schedule",
      requested_by: b.requested_by,
      target_id: b.source_id,
      import_run_id: null,
      parent_id: null,
      dedup_key: jobDedupKeyForBackfillRun(b.id),
      summary: backfillSummary(b),
      error: null,
      queued_at: at,
      started_at: at,
      heartbeat_at: at,
      deadline_at: jobQuietDeadline("backfill", at),
      finished_at: null,
    })
    .execute();
  return id;
}

/** How each finished backfill status ends its run. */
const ENDINGS: Partial<
  Record<BackfillStatus, "succeeded" | "failed" | "cancelled">
> = {
  done: "succeeded",
  failed: "failed",
  cancelled: "cancelled",
};

/**
 * Pauses or ends a backfill's open run to match a backfill that isn't active.
 * @param db The database.
 * @param runId The open run.
 * @param b The backfill.
 * @param summary The run's summary, as JSON.
 * @param at The time, ISO 8601.
 * @returns Nothing.
 */
async function settleRun(
  db: Db,
  runId: string,
  b: Backfill,
  summary: string,
  at: string,
): Promise<void> {
  if (b.status === "paused") {
    await db
      .updateTable("job_run")
      .set({ status: "paused", summary, heartbeat_at: at, deadline_at: null })
      .where("id", "=", runId)
      .execute();
    return;
  }
  const ending = ENDINGS[b.status];
  if (!ending) return;
  await db
    .updateTable("job_run")
    .set({
      status: ending,
      summary,
      error: ending === "failed" ? (b.last_error ?? "Backfill failed") : null,
      finished_at: at,
    })
    .where("id", "=", runId)
    .execute();
}

/**
 * Brings a backfill's run in line with the backfill: opens or resumes it
 * while active (each call is a heartbeat), pauses it, or ends it.
 * @param db The database.
 * @param backfillId The backfill.
 * @param at The time, ISO 8601.
 * @returns The open run's ID while the backfill is active, else null.
 */
export async function syncBackfillRun(
  db: Db,
  backfillId: string,
  at: string,
): Promise<string | null> {
  const b = await db
    .selectFrom("source_backfill")
    .selectAll()
    .where("id", "=", backfillId)
    .executeTakeFirst();
  if (!b) return null;
  const open = await openBackfillRun(db, backfillId);
  const summary = backfillSummary(b);
  if (b.status === "active") {
    if (!open) return await openRun(db, b, at);
    await db
      .updateTable("job_run")
      .set({
        status: "running",
        summary,
        heartbeat_at: at,
        deadline_at: jobQuietDeadline("backfill", at),
      })
      .where("id", "=", open.id)
      .execute();
    return open.id;
  }
  if (open) await settleRun(db, open.id, b, summary, at);
  return null;
}

/**
 * Marks a backfill's open run as waiting on purpose, so it isn't shown as
 * stuck while backfills are paused.
 * @param db The database.
 * @param backfillId The backfill.
 * @param at The time, ISO 8601.
 * @returns Nothing.
 */
export async function waitBackfillRun(
  db: Db,
  backfillId: string,
  at: string,
): Promise<void> {
  const open = await openBackfillRun(db, backfillId);
  if (open?.status !== "running") return;
  await db
    .updateTable("job_run")
    .set({ heartbeat_at: at, deadline_at: null })
    .where("id", "=", open.id)
    .execute();
  await appendJobRunLog(db, open.id, [
    { at, level: "info", message: "Waiting: backfills are paused" },
  ]);
}
