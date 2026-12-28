/**
 * Scheduled job creation: cron imports, transcript scans and the direct
 * hourly link check. Kept separate from Worker entrypoints so it is testable
 * without Cloudflare's Worker Loader or generated plugin bundles.
 */
import {
  ActiveJobRunError,
  createDb,
  createJobRun,
  failJobRun,
  failStuckJobRun,
  isSchedulePaused,
  jobDedupKeyForImport,
  LINK_CHECK_DEDUP_KEY,
  purgeUnconfirmed,
  TRANSCRIPT_SCAN_DEDUP_KEY,
  type BackfillChunkMessage,
} from "@pma/db";

import { runHourly, type HourlySummary } from "./hourly.ts";
import { failJobRunFromError, finishLinkCheckJobRun } from "./job-runs.ts";
import { politeFetch } from "./polite.ts";

/** A queued import or scheduled scan. */
export type ImportMessage =
  | { sourceId: string; trigger: "schedule" | "manual"; jobRunId: string }
  // One chunk of a source backfill (backfill-jobs.ts).
  | BackfillChunkMessage
  | { replayRunId: string }
  | { kind: "captions"; jobRunId: string }
  | { kind: "transcription"; meetingId: string; jobRunId: string }
  // The hourly link checks and archive.org lookups, run now from /admin.
  | { kind: "hourly"; jobRunId: string };

/** The bindings needed to create scheduled jobs. */
export interface SchedulerEnv {
  DB: D1Database;
  IMPORT_QUEUE: Queue<ImportMessage>;
  ARCHIVE_ORG_KEYS?: string;
}

/**
 * Describes an error for a job's readable error column.
 * @param error Anything thrown.
 * @returns Its message.
 */
function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * Runs the hourly link checks and archive.org lookups.
 * @param env The bindings.
 * @param jobRunId The link check's run, if any.
 * @returns What they did.
 */
export async function runHourlyJob(
  env: Pick<SchedulerEnv, "DB" | "ARCHIVE_ORG_KEYS">,
  jobRunId?: string,
): Promise<HourlySummary> {
  return await runHourly({
    db: createDb(env.DB),
    fetch: politeFetch,
    archiveKeys: env.ARCHIVE_ORG_KEYS,
    jobRunId,
  });
}

/**
 * Creates a scheduled run, returning null when its deduplication key is
 * already active. A stuck run holding the key is failed first, so work that
 * died without finishing is tried again at its next turn.
 * @param database The D1 binding.
 * @param input The run.
 * @returns The new run ID, or null for an active duplicate.
 */
async function createScheduledRun(
  database: D1Database,
  input: Parameters<typeof createJobRun>[1],
): Promise<string | null> {
  const { dedupKey, queuedAt } = input;
  if (await failStuckJobRun(createDb(database), dedupKey, queuedAt)) {
    console.warn("Failed a stuck run to run its work again", dedupKey);
  }
  try {
    return await createJobRun(database, input);
  } catch (error) {
    if (!(error instanceof ActiveJobRunError)) throw error;
    console.warn("Skipped a scheduled run: another is active", dedupKey);
    return null;
  }
}

/**
 * Sends the queued messages, failing their runs if the queue refuses.
 * @param db The database.
 * @param queue The queue binding.
 * @param queued The created run IDs and messages.
 * @returns Nothing.
 */
async function sendScheduledRuns(
  db: ReturnType<typeof createDb>,
  queue: Queue<ImportMessage>,
  queued: readonly { id: string; body: ImportMessage }[],
): Promise<void> {
  if (queued.length === 0) return;
  try {
    await queue.sendBatch(queued.map(({ body }) => ({ body })));
  } catch (error) {
    const failedAt = new Date().toISOString();
    for (const job of queued) {
      // oxlint-disable-next-line no-await-in-loop -- small fixed batch
      await failJobRun(db, job.id, {
        error: "Couldn't queue job: " + message(error),
        at: failedAt,
      });
    }
    throw error;
  }
}

/**
 * Queues the scheduled imports and the transcript scan, recording one job
 * run per message first. If queueing fails, those runs become failed. A
 * paused schedule queues nothing.
 * @param env The database and queue bindings.
 * @param now The time to record.
 * @returns The IDs of the created job runs.
 */
export async function runScheduledJobs(
  env: Pick<SchedulerEnv, "DB" | "IMPORT_QUEUE">,
  now = new Date(),
): Promise<{ jobRunIds: string[] }> {
  const db = createDb(env.DB);
  const at = now.toISOString();
  await purgeUnconfirmed(db, at);
  const sources = (await isSchedulePaused(db, "imports"))
    ? []
    : await db
        .selectFrom("source")
        .select("id")
        .where("enabled", "=", 1)
        .execute();
  const queued: { id: string; body: ImportMessage }[] = [];
  for (const source of sources) {
    // oxlint-disable-next-line no-await-in-loop -- one short insert per source
    const id = await createScheduledRun(env.DB, {
      kind: "import",
      trigger: "schedule",
      targetId: source.id,
      dedupKey: jobDedupKeyForImport(source.id),
      queuedAt: at,
    });
    if (id) {
      queued.push({
        id,
        body: { sourceId: source.id, trigger: "schedule", jobRunId: id },
      });
    }
  }
  const scanId = (await isSchedulePaused(db, "transcript_scan"))
    ? null
    : await createScheduledRun(env.DB, {
        kind: "transcript_scan",
        trigger: "schedule",
        dedupKey: TRANSCRIPT_SCAN_DEDUP_KEY,
        queuedAt: at,
      });
  // After the imports, so new recordings are looked up in the same round.
  if (scanId) {
    queued.push({ id: scanId, body: { kind: "captions", jobRunId: scanId } });
  }
  await sendScheduledRuns(db, env.IMPORT_QUEUE, queued);
  return { jobRunIds: queued.map((job) => job.id) };
}

/**
 * Runs the direct hourly link check and records it as a running job. A
 * duplicate active link check is skipped, and so is a paused one.
 * @param env The bindings.
 * @param now The time it started.
 * @param run The hourly runner; defaults to the real checks.
 * @returns Its summary, or null when it's paused or another is active.
 */
export async function runScheduledLinkCheck(
  env: Pick<SchedulerEnv, "DB" | "ARCHIVE_ORG_KEYS">,
  now = new Date(),
  run: (
    env: Pick<SchedulerEnv, "DB" | "ARCHIVE_ORG_KEYS">,
    jobRunId?: string,
  ) => Promise<HourlySummary> = runHourlyJob,
): Promise<HourlySummary | null> {
  const db = createDb(env.DB);
  if (await isSchedulePaused(db, "link_check")) return null;
  const at = now.toISOString();
  const jobRunId = await createScheduledRun(env.DB, {
    kind: "link_check",
    trigger: "schedule",
    dedupKey: LINK_CHECK_DEDUP_KEY,
    queuedAt: at,
    status: "running",
    startedAt: at,
  });
  if (!jobRunId) return null;
  try {
    const summary = await run(env, jobRunId);
    await finishLinkCheckJobRun(
      db,
      jobRunId,
      summary.links,
      new Date().toISOString(),
    );
    return summary;
  } catch (error) {
    await failJobRunFromError(db, jobRunId, error, new Date().toISOString());
    throw error;
  }
}
