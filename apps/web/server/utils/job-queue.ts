/**
 * Creates durable manual job runs before queueing their messages. Shared by
 * the admin operations API, per-source imports and the first import when an
 * admin adds a place.
 */
import {
  ActiveJobRunError,
  createJobRun,
  failJobRun,
  type Actor,
  type Db,
  type JobKind,
} from "@pma/db";
import type { H3Event } from "h3";

import type { CloudflareEnv, IngestMessage } from "../env";

/** The queue methods enqueueing needs. */
export interface JobQueue {
  sendBatch(messages: { body: IngestMessage }[]): Promise<unknown>;
}

/** One job to create and queue for a signed-in admin. */
export interface ManualJobSpec {
  kind: JobKind;
  targetId?: string | null;
  dedupKey: string;
  /** The failed run this one retries, recorded in both runs' history. */
  retryOf?: string | null;
  /** Builds the queue message once the run ID exists. */
  message: (jobRunId: string) => IngestMessage;
}

/** The error thrown when the created runs could not be queued. */
export class JobEnqueueError extends Error {
  /** The runs now marked failed. */
  readonly runIds: string[];

  /**
   * Builds the error.
   * @param message Why queueing failed.
   * @param runIds The runs marked failed.
   */
  constructor(message: string, runIds: string[]) {
    super(message);
    this.name = "JobEnqueueError";
    this.runIds = runIds;
  }
}

/**
 * Creates one manual run and its audit event, returning null for an active
 * duplicate.
 * @param d1 The D1 binding.
 * @param admin The requesting admin.
 * @param spec The job.
 * @param at When it was queued.
 * @returns The new run ID, or null if it duplicates active work.
 */
async function createManualRun(
  d1: CloudflareEnv["DB"],
  admin: Actor,
  spec: ManualJobSpec,
  at: string,
): Promise<string | null> {
  try {
    return await createJobRun(d1, {
      kind: spec.kind,
      trigger: "manual",
      targetId: spec.targetId ?? null,
      requestedBy: admin,
      dedupKey: spec.dedupKey,
      queuedAt: at,
      retryOf: spec.retryOf ?? null,
    });
  } catch (error) {
    if (error instanceof ActiveJobRunError) return null;
    throw error;
  }
}

/**
 * Marks newly created runs failed and turns a queue failure into the route's
 * enqueue error.
 * @param db The database.
 * @param runIds The runs that could not be queued.
 * @param error What the queue threw.
 * @returns Never; throws JobEnqueueError.
 */
async function failCreatedRuns(
  db: Db,
  runIds: string[],
  error: unknown,
): Promise<never> {
  const reason = error instanceof Error ? error.message : String(error);
  const failedAt = new Date().toISOString();
  for (const id of runIds) {
    // oxlint-disable-next-line no-await-in-loop -- at most one batch of runs
    await failJobRun(db, id, {
      error: "Couldn't queue job: " + reason,
      at: failedAt,
    });
  }
  throw new JobEnqueueError("Couldn't queue job: " + reason, runIds);
}

/**
 * Creates one queued run (and its audit event) per job in D1 before sending
 * any queue messages. Active duplicates are skipped. If the queue send fails,
 * every newly created run is marked failed instead of staying queued.
 * @param options The bindings, admin, and jobs to enqueue.
 * @returns The created run IDs and any duplicate deduplication keys.
 */
export async function enqueueManualJobs(options: {
  d1: CloudflareEnv["DB"];
  db: Db;
  queue: JobQueue;
  admin: Actor;
  jobs: readonly ManualJobSpec[];
  now?: Date;
}): Promise<{ runIds: string[]; duplicateKeys: string[] }> {
  const at = (options.now ?? new Date()).toISOString();
  const created: { id: string; spec: ManualJobSpec }[] = [];
  const duplicateKeys: string[] = [];
  for (const spec of options.jobs) {
    // oxlint-disable-next-line no-await-in-loop -- each run and its audit event are one D1 batch
    const id = await createManualRun(options.d1, options.admin, spec, at);
    if (id) created.push({ id, spec });
    else duplicateKeys.push(spec.dedupKey);
  }

  if (created.length > 0) {
    try {
      await options.queue.sendBatch(
        created.map(({ id, spec }) => ({ body: spec.message(id) })),
      );
    } catch (error) {
      await failCreatedRuns(
        options.db,
        created.map((run) => run.id),
        error,
      );
    }
  }
  return {
    runIds: created.map((run) => run.id),
    duplicateKeys,
  };
}

/**
 * Gets the queue and D1 bindings an admin job route needs, or throws a clear
 * server configuration error.
 * @param event The current request.
 * @returns The D1 and queue bindings.
 */
export function jobQueueBindings(event: H3Event): {
  d1: CloudflareEnv["DB"];
  queue: JobQueue;
} {
  const d1 = event.context.cloudflare?.env.DB;
  const queue = event.context.cloudflare?.env.IMPORT_QUEUE;
  if (!d1 || !queue) {
    throw createError({
      statusCode: 500,
      statusMessage: "The job queue is not configured",
    });
  }
  return { d1, queue };
}

/**
 * Converts a queue send failure into a 503 response while preserving other
 * errors.
 * @param error Anything thrown while queueing.
 * @param statusMessage The route's readable context.
 * @returns Never; throws.
 */
export function throwJobEnqueueError(
  error: unknown,
  statusMessage: string,
): never {
  if (error instanceof JobEnqueueError) {
    throw createError({
      statusCode: 503,
      statusMessage,
      data: { error: error.message, runIds: error.runIds },
    });
  }
  throw error;
}
