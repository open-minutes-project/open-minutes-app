/**
 * The transcription queue: which engine new jobs go to, jobs waiting for an
 * engine, and the leases transcription workers hold while they work.
 */
import type { Db } from "./index.ts";
import type { TranscriptionEngine } from "./schema.ts";

/** How long a claim lasts without word from the worker. */
export const WORKER_LEASE_MS = 60 * 60 * 1000;

/** Claims before a worker job is given up on. */
export const WORKER_MAX_ATTEMPTS = 3;

/** A recording to put in the queue. */
export interface QueuedRecording {
  youtubeId: string;
  archiveItem: string;
  audioFile: string;
  audioSeconds: number;
}

/**
 * Puts a recording in the queue for an engine, replacing any earlier job.
 * @param db The database.
 * @param recording The recording.
 * @param engine Its engine.
 * @param now The current time.
 * @returns Nothing.
 */
export async function queueTranscriptionJob(
  db: Db,
  recording: QueuedRecording,
  engine: TranscriptionEngine,
  now: Date,
): Promise<void> {
  const row = {
    youtube_id: recording.youtubeId,
    workflow_id: "",
    status: "queued" as const,
    engine,
    model: null,
    archive_item: recording.archiveItem,
    audio_file: recording.audioFile,
    audio_seconds: Math.ceil(recording.audioSeconds),
    started_at: now.toISOString(),
    finished_at: null,
    error: null,
    worker_id: null,
    lease_until: null,
    attempts: 0,
  };
  await db
    .insertInto("transcription_job")
    .values(row)
    .onConflict((oc) => oc.column("youtube_id").doUpdateSet(row))
    .execute();
}

/**
 * Lists jobs waiting for a Workflow engine, oldest first.
 * @param db The database.
 * @param engine The engine.
 * @param limit The most to return.
 * @returns The recordings.
 */
export async function listQueuedJobs(
  db: Db,
  engine: TranscriptionEngine,
  limit: number,
): Promise<QueuedRecording[]> {
  return await db
    .selectFrom("transcription_job")
    .select([
      "youtube_id as youtubeId",
      "archive_item as archiveItem",
      "audio_file as audioFile",
      "audio_seconds as audioSeconds",
    ])
    .where("engine", "=", engine)
    .where("status", "=", "queued")
    .orderBy("started_at")
    .limit(limit)
    .execute();
}

/**
 * Counts jobs waiting for a worker or held by one.
 * @param db The database.
 * @returns How many.
 */
export async function countWorkerBacklog(db: Db): Promise<number> {
  const row = await db
    .selectFrom("transcription_job")
    .select((eb) => eb.fn.countAll<number>().as("n"))
    .where("engine", "=", "worker")
    .where("status", "in", ["queued", "running"])
    .executeTakeFirstOrThrow();
  return Number(row.n);
}

/**
 * Selects the oldest worker job that's waiting, or whose lease ran out.
 * @param db The database.
 * @param iso The current time.
 * @returns The subquery.
 */
function nextWorkerJob(db: Db, iso: string) {
  return db
    .selectFrom("transcription_job")
    .select("youtube_id")
    .where("engine", "=", "worker")
    .where((eb) =>
      eb.or([
        eb("status", "=", "queued"),
        eb.and([eb("status", "=", "running"), eb("lease_until", "<", iso)]),
      ]),
    )
    .orderBy("started_at")
    .limit(1);
}

/** A job a worker has claimed. */
export interface ClaimedJob {
  youtubeId: string;
  archiveItem: string;
  audioFile: string;
  audioSeconds: number;
  leaseUntil: string;
}

/**
 * Hands the oldest waiting worker job to a worker, or one whose last
 * worker's lease ran out.
 * @param db The database.
 * @param workerId The worker.
 * @param now The current time.
 * @returns The job, or undefined if none is waiting.
 */
export async function claimWorkerJob(
  db: Db,
  workerId: string,
  now: Date,
): Promise<ClaimedJob | undefined> {
  const iso = now.toISOString();
  const leaseUntil = new Date(now.getTime() + WORKER_LEASE_MS).toISOString();
  // One statement picks and claims, so two workers never get the same job.
  const row = await db
    .updateTable("transcription_job")
    .set((eb) => ({
      status: "running",
      worker_id: workerId,
      lease_until: leaseUntil,
      attempts: eb("attempts", "+", 1),
    }))
    .where("youtube_id", "=", nextWorkerJob(db, iso))
    .returning([
      "youtube_id as youtubeId",
      "archive_item as archiveItem",
      "audio_file as audioFile",
      "audio_seconds as audioSeconds",
      "attempts",
    ])
    .executeTakeFirst();
  if (!row) return undefined;
  if (row.attempts > WORKER_MAX_ATTEMPTS) {
    await failJob(db, row.youtubeId, "Workers gave up on it too often", now);
    return await claimWorkerJob(db, workerId, now);
  }
  return {
    youtubeId: row.youtubeId,
    archiveItem: row.archiveItem,
    audioFile: row.audioFile,
    audioSeconds: row.audioSeconds,
    leaseUntil,
  };
}

/**
 * Marks a job failed.
 * @param db The database.
 * @param youtubeId The recording.
 * @param error Why.
 * @param now The current time.
 * @returns Nothing.
 */
async function failJob(
  db: Db,
  youtubeId: string,
  error: string,
  now: Date,
): Promise<void> {
  await db
    .updateTable("transcription_job")
    .set({
      status: "failed",
      error: error.slice(0, 1000),
      finished_at: now.toISOString(),
      lease_until: null,
    })
    .where("youtube_id", "=", youtubeId)
    .execute();
}

/**
 * Whether a worker still holds a job.
 * @param db The database.
 * @param youtubeId The job's recording.
 * @param workerId The worker.
 * @returns The job's audio, or undefined if the worker no longer holds it.
 */
export async function getHeldJob(
  db: Db,
  youtubeId: string,
  workerId: string,
): Promise<{ archiveItem: string; audioFile: string } | undefined> {
  return await db
    .selectFrom("transcription_job")
    .select(["archive_item as archiveItem", "audio_file as audioFile"])
    .where("youtube_id", "=", youtubeId)
    .where("worker_id", "=", workerId)
    .where("status", "=", "running")
    .executeTakeFirst();
}

/**
 * Extends a worker's lease on a job it's still working on.
 * @param db The database.
 * @param youtubeId The job's recording.
 * @param workerId The worker.
 * @param now The current time.
 * @returns The new lease end, or undefined if the worker no longer holds it.
 */
export async function extendWorkerLease(
  db: Db,
  youtubeId: string,
  workerId: string,
  now: Date,
): Promise<string | undefined> {
  const leaseUntil = new Date(now.getTime() + WORKER_LEASE_MS).toISOString();
  const result = await db
    .updateTable("transcription_job")
    .set({ lease_until: leaseUntil })
    .where("youtube_id", "=", youtubeId)
    .where("worker_id", "=", workerId)
    .where("status", "=", "running")
    .executeTakeFirst();
  return result.numUpdatedRows > 0n ? leaseUntil : undefined;
}

/**
 * Gives a job back after a worker failed it: queued again, or failed once it
 * has been tried too often.
 * @param db The database.
 * @param youtubeId The job's recording.
 * @param workerId The worker.
 * @param error What went wrong.
 * @param now The current time.
 * @returns Whether the worker held the job.
 */
export async function releaseWorkerJob(
  db: Db,
  youtubeId: string,
  workerId: string,
  error: string,
  now: Date,
): Promise<boolean> {
  const job = await db
    .selectFrom("transcription_job")
    .select("attempts")
    .where("youtube_id", "=", youtubeId)
    .where("worker_id", "=", workerId)
    .where("status", "=", "running")
    .executeTakeFirst();
  if (!job) return false;
  if (job.attempts >= WORKER_MAX_ATTEMPTS) {
    await failJob(db, youtubeId, error, now);
    return true;
  }
  await db
    .updateTable("transcription_job")
    .set({
      status: "queued",
      error: error.slice(0, 1000),
      worker_id: null,
      lease_until: null,
    })
    .where("youtube_id", "=", youtubeId)
    .execute();
  return true;
}
