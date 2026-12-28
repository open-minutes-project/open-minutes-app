/**
 * Runs source backfills (issue #143) on the import queue: each chunk is an
 * import of a date range, newest first. After a chunk, the backfill saves its
 * place and queues the next chunk a little later, so routine imports run in
 * between. The crons queue any active backfill with no chunk in flight, which
 * starts new backfills and picks up one whose next chunk was never queued.
 */
import type { D1Database } from "@cloudflare/workers-types";
import {
  BACKFILL_SPACING_SECONDS,
  createBackfillChunkJob,
  createDb,
  failJobRun,
  isSchedulePaused,
  listIdleBackfills,
  recordBackfillChunk,
  startDueRechecks,
  waitBackfillRun,
  type BackfillChunkMessage,
  type ChunkOutcome,
} from "@pma/db";

import { executeClaimedJob } from "./job-execution.ts";
import type { ImportSummary } from "./run-record.ts";
import type { ImportDeps } from "./run-state.ts";
import { runImport } from "./run.ts";

/** The bindings backfills need to queue their chunks. */
export interface BackfillEnv {
  DB: D1Database;
  IMPORT_QUEUE: {
    send(
      message: BackfillChunkMessage,
      options?: { delaySeconds?: number },
    ): Promise<unknown>;
  };
}

/** A run's default time budget; see `ImportDeps.timeBudgetMs`. */
const DEFAULT_BUDGET_MS = 10 * 60_000;

/**
 * Queues a backfill's next chunk, recording its job run first. If the queue
 * refuses, the run is marked failed and the next cron tries again.
 * @param env The bindings.
 * @param backfillId The backfill.
 * @param delaySeconds How long the queue holds the message.
 * @param now The time.
 * @returns The chunk's job run ID, or null when there's nothing to queue.
 */
export async function queueBackfillChunk(
  env: BackfillEnv,
  backfillId: string,
  delaySeconds: number,
  now = new Date(),
): Promise<string | null> {
  const db = createDb(env.DB);
  const message = await createBackfillChunkJob(
    env.DB,
    db,
    backfillId,
    now.toISOString(),
    delaySeconds,
  );
  if (!message) return null;
  try {
    await env.IMPORT_QUEUE.send(message, { delaySeconds });
  } catch (error) {
    await failJobRun(db, message.jobRunId, {
      error: "Couldn't queue backfill chunk: " + String(error),
      at: new Date().toISOString(),
    });
    throw error;
  }
  return message.jobRunId;
}

/**
 * Queues a chunk for every active backfill that has none in flight, unless
 * backfills are paused.
 * @param env The bindings.
 * @param now The time.
 * @returns The job run IDs queued.
 */
export async function queueIdleBackfills(
  env: BackfillEnv,
  now = new Date(),
): Promise<string[]> {
  const db = createDb(env.DB);
  if (await isSchedulePaused(db, "backfills")) return [];
  const queued: string[] = [];
  for (const id of await listIdleBackfills(db)) {
    try {
      // oxlint-disable-next-line no-await-in-loop -- a few backfills at most
      const jobRunId = await queueBackfillChunk(env, id, 0, now);
      if (jobRunId) queued.push(jobRunId);
    } catch (error) {
      console.error("Queueing a backfill chunk failed", id, error);
    }
  }
  return queued;
}

/**
 * Starts the weekly rechecks that are due and queues their first chunks,
 * unless backfills are paused. Runs with the imports, whose times avoid
 * BoardBook's maintenance window, and after them, so they go first.
 * @param env The bindings.
 * @param now The time.
 * @returns The job run IDs queued.
 */
export async function queueDueRechecks(
  env: BackfillEnv,
  now = new Date(),
): Promise<string[]> {
  const db = createDb(env.DB);
  if (await isSchedulePaused(db, "backfills")) return [];
  const started = await startDueRechecks(db, now);
  return started.length > 0 ? await queueIdleBackfills(env, now) : [];
}

/**
 * Turns an import's summary into what the backfill needs to know.
 * @param summary The chunk's import.
 * @param durationMs How long it took.
 * @param budgetMs How long it could have taken.
 * @returns The outcome.
 */
function chunkOutcome(
  summary: ImportSummary,
  durationMs: number,
  budgetMs: number,
): ChunkOutcome {
  return {
    status: summary.status,
    meetingsDeferred: summary.meetingsDeferred,
    meetingsCreated: summary.meetingsCreated,
    meetingsUpdated: summary.meetingsUpdated,
    meetingsFailed: summary.meetingsFailed,
    error: summary.errors[0]?.message ?? null,
    durationMs,
    budgetMs,
  };
}

/**
 * Runs one backfill chunk, saves the backfill's place and queues the next
 * chunk while the backfill is active and backfills aren't paused.
 * @param env The bindings.
 * @param importDeps What the import runs against.
 * @param body The chunk's message.
 * @returns The chunk's import summary, or null when it had already finished.
 */
export async function runBackfillChunk(
  env: BackfillEnv,
  importDeps: ImportDeps,
  body: BackfillChunkMessage,
): Promise<ImportSummary | null> {
  const db = createDb(env.DB);
  const clock = importDeps.now ?? (() => new Date());
  const started = Date.now();
  const summary = await executeClaimedJob(
    db,
    body.jobRunId,
    clock,
    async () =>
      await runImport(importDeps, {
        sourceId: body.sourceId,
        trigger: "schedule",
        range: body.range,
        jobRunId: body.jobRunId,
        backfillId: body.backfillId,
      }),
    async () => {},
  );
  if (!summary) return null;
  const outcome = chunkOutcome(
    summary,
    Date.now() - started,
    importDeps.timeBudgetMs ?? DEFAULT_BUDGET_MS,
  );
  const status = await recordBackfillChunk(
    db,
    body.backfillId,
    body.range,
    { runId: summary.runId, outcome },
    clock().toISOString(),
  );
  if (status === "active" && (await isSchedulePaused(db, "backfills"))) {
    // The crons queue the next chunk once backfills are resumed.
    await waitBackfillRun(db, body.backfillId, clock().toISOString());
  } else if (status === "active") {
    await queueBackfillChunk(
      env,
      body.backfillId,
      BACKFILL_SPACING_SECONDS,
      clock(),
    );
  }
  return summary;
}
