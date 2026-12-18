/**
 * Source backfills (issue #143): starting one, queueing its chunks as import
 * jobs, saving its place after each chunk, and an admin's pause, resume and
 * cancel. The rules for chunks are in backfill-plan.ts.
 */
import type { D1Database } from "@cloudflare/workers-types";
import { sql, type CompiledQuery, type Selectable } from "kysely";

import { buildAuditEvent, type Actor } from "./audit.ts";
import {
  advanceBackfill,
  backfillChunk,
  type BackfillRange,
  type ChunkOutcome,
} from "./backfill-plan.ts";
import { syncBackfillRun } from "./backfill-runs.ts";
import type { Db } from "./index.ts";
import {
  ACTIVE_JOB_STATUSES,
  ActiveJobRunError,
  jobDedupKeyForBackfill,
} from "./job-run-types.ts";
import { createJobRun } from "./job-runs.ts";
import type { BackfillStatus, SourceBackfillTable } from "./schema-imports.ts";
import { newTypeId } from "./typeid.ts";

export * from "./backfill-plan.ts";

/** The queue message for one backfill chunk. */
export interface BackfillChunkMessage {
  sourceId: string;
  trigger: "schedule";
  jobRunId: string;
  backfillId: string;
  range: BackfillRange;
}

/** Thrown when a source already has an active or paused backfill. */
export class OpenBackfillError extends Error {
  /**
   * Builds the error.
   * @param sourceId The source.
   */
  constructor(sourceId: string) {
    super(`source ${sourceId} already has an open backfill`);
    this.name = "OpenBackfillError";
  }
}

/**
 * Runs compiled statements in one D1 batch.
 * @param d1 The D1 binding.
 * @param statements The statements.
 */
async function runBatch(
  d1: D1Database,
  statements: CompiledQuery[],
): Promise<void> {
  await d1.batch(
    statements.map((s) =>
      d1.prepare(s.sql).bind(...(s.parameters as unknown[])),
    ),
  );
}

/**
 * Loads one backfill.
 * @param db The database.
 * @param id The backfill.
 * @returns It, or undefined.
 */
export async function getBackfill(
  db: Db,
  id: string,
): Promise<Selectable<SourceBackfillTable> | undefined> {
  return await db
    .selectFrom("source_backfill")
    .selectAll()
    .where("id", "=", id)
    .executeTakeFirst();
}

/**
 * Starts a backfill of a source's history, newest first. Moves the source's
 * earliest date back to the backfill's start, so routine runs and the
 * backfill agree on how far the source goes.
 * @param d1 The D1 binding.
 * @param db The database.
 * @param input The source, dates and admin.
 * @param input.sourceId The source.
 * @param input.range The dates to import.
 * @param input.actor The admin who asked.
 * @param input.now The time, ISO 8601.
 * @returns The new backfill's ID.
 */
export async function startBackfill(
  d1: D1Database,
  db: Db,
  input: { sourceId: string; range: BackfillRange; actor: Actor; now: string },
): Promise<string> {
  const id = newTypeId("source_backfill");
  const { sourceId, range, actor, now } = input;
  const statements = [
    db
      .insertInto("source_backfill")
      .values({
        id,
        source_id: sourceId,
        range_from: range.from,
        range_to: range.to,
        cursor: range.to,
        requested_by: actor.id,
        created_at: now,
        updated_at: now,
      })
      .compile(),
    db
      .updateTable("source")
      .set({ earliest_date: range.from, updated_at: now })
      .where("id", "=", sourceId)
      .where((eb) =>
        eb.or([
          eb("earliest_date", "is", null),
          eb("earliest_date", ">", range.from),
        ]),
      )
      .compile(),
    buildAuditEvent(db, {
      actor,
      action: "source.backfill.start",
      targetId: sourceId,
      after: { backfillId: id, ...range },
      now,
    }),
  ];
  try {
    await runBatch(d1, statements);
  } catch (error) {
    if (/UNIQUE constraint failed: source_backfill/iu.test(String(error))) {
      throw new OpenBackfillError(sourceId);
    }
    throw error;
  }
  return id;
}

/**
 * Creates the job run for a backfill's next chunk, under the backfill's own
 * run, and returns its queue message for the caller to send. A backfill with
 * nothing left becomes done.
 * @param d1 The D1 binding.
 * @param db The database.
 * @param id The backfill.
 * @param now The time, ISO 8601.
 * @param delaySeconds How long the queue will hold the message.
 * @returns The message, or null when the backfill isn't active, is done, or
 *   already has a chunk queued or running.
 */
export async function createBackfillChunkJob(
  d1: D1Database,
  db: Db,
  id: string,
  now: string,
  delaySeconds = 0,
): Promise<BackfillChunkMessage | null> {
  const b = await getBackfill(db, id);
  if (b?.status !== "active") return null;
  const range = backfillChunk(b);
  if (!range) {
    await db
      .updateTable("source_backfill")
      .set({ status: "done", finished_at: now, updated_at: now })
      .where("id", "=", id)
      .execute();
    await syncBackfillRun(db, id, now);
    return null;
  }
  const parentId = await syncBackfillRun(db, id, now);
  try {
    const jobRunId = await createJobRun(d1, {
      kind: "import",
      trigger: "schedule",
      targetId: b.source_id,
      dedupKey: jobDedupKeyForBackfill(id),
      queuedAt: now,
      delaySeconds,
      parentId,
      summary: { backfillId: id, range },
    });
    return {
      sourceId: b.source_id,
      trigger: "schedule",
      jobRunId,
      backfillId: id,
      range,
    };
  } catch (error) {
    if (error instanceof ActiveJobRunError) return null;
    throw error;
  }
}

/**
 * Active backfills with no chunk queued or running: new ones, and any whose
 * next chunk was never queued (such as after a Worker restart).
 * @param db The database.
 * @returns Their IDs.
 */
export async function listIdleBackfills(db: Db): Promise<string[]> {
  const rows = await db
    .selectFrom("source_backfill as b")
    .innerJoin("source as s", "s.id", "b.source_id")
    .select("b.id")
    .where("b.status", "=", "active")
    .where("s.enabled", "=", 1)
    .where(({ not, exists, selectFrom }) =>
      not(
        exists(
          selectFrom("job_run as j")
            .select("j.id")
            .whereRef("j.dedup_key", "=", sql<string>`'backfill:' || b.id`)
            .where("j.status", "in", ACTIVE_JOB_STATUSES),
        ),
      ),
    )
    .orderBy("b.created_at")
    .execute();
  return rows.map((r) => r.id);
}

/**
 * Saves where a backfill stands after one of its chunks ran. A chunk that
 * isn't the one the backfill expects (an old retry) changes nothing.
 * @param db The database.
 * @param id The backfill.
 * @param chunk The dates the chunk covered.
 * @param run The chunk's import run and outcome.
 * @param run.runId The import run.
 * @param run.outcome What it did.
 * @param now The time, ISO 8601.
 * @returns The backfill's status afterwards, or null if nothing changed.
 */
export async function recordBackfillChunk(
  db: Db,
  id: string,
  chunk: BackfillRange,
  run: { runId: string; outcome: ChunkOutcome },
  now: string,
): Promise<BackfillStatus | null> {
  const b = await getBackfill(db, id);
  if (b?.cursor !== chunk.to) return null;
  const next = advanceBackfill(b, chunk, run.outcome);
  // A pause or cancel during the chunk stands; only its own end is new.
  const status =
    b.status === "active" || next.finished ? next.status : b.status;
  await db
    .updateTable("source_backfill")
    .set((eb) => ({
      cursor: next.cursor,
      chunk_days: next.chunk_days,
      status,
      failures: next.failures,
      chunks_done: eb("chunks_done", "+", next.chunksDone),
      meetings_created: eb("meetings_created", "+", next.meetingsCreated),
      meetings_updated: eb("meetings_updated", "+", next.meetingsUpdated),
      meetings_failed: eb("meetings_failed", "+", next.meetingsFailed),
      last_run_id: run.runId,
      last_error: next.last_error,
      updated_at: now,
      finished_at: next.finished ? now : null,
    }))
    .where("id", "=", id)
    .where("cursor", "=", chunk.to)
    .execute();
  await syncBackfillRun(db, id, now);
  return status;
}
