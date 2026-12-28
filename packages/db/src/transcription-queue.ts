/**
 * The transcription queue: which engine new jobs go to, jobs waiting for an
 * engine, and the leases transcription workers hold while they work.
 */
import type { Db } from "./index.ts";
import { waitJobRun } from "./job-run-progress.ts";
import type {
  TranscriptionAudioSource,
  TranscriptionEngine,
} from "./schema.ts";
import { failTranscriptionJob } from "./transcription-failure.ts";
import {
  holdLinkedJobRun,
  waitLinkedJobRun,
} from "./transcription-progress.ts";

/** How long a claim lasts without word from the worker. */
export const WORKER_LEASE_MS = 60 * 60 * 1000;

/** Claims before a worker job is given up on. */
export const WORKER_MAX_ATTEMPTS = 3;

/** An Archive-backed recording to put in the queue. */
export interface ArchiveQueuedRecording {
  youtubeId: string;
  audioSource: "archive";
  archiveItem: string;
  audioFile: string;
  audioSeconds: number;
  /** The job run it already fulfills, when listed from the queue. */
  jobRunId?: string | null;
}

/** A public YouTube recording a worker will fetch itself. */
export interface YouTubeQueuedRecording {
  youtubeId: string;
  audioSource: "youtube";
  /** Unknown until a worker fetches it; stored as zero. */
  audioSeconds?: number;
}

/** A recording to put in the queue. */
export type QueuedRecording = ArchiveQueuedRecording | YouTubeQueuedRecording;

/**
 * Puts a recording in the queue for an engine, replacing any earlier job.
 * @param db The database.
 * @param recording The recording.
 * @param engine Its engine.
 * @param now The current time.
 * @param jobRunId The targeted job run this recording fulfills, if any.
 * @returns Nothing.
 */
export async function queueTranscriptionJob(
  db: Db,
  recording: QueuedRecording,
  engine: TranscriptionEngine,
  now: Date,
  jobRunId: string | null = null,
): Promise<void> {
  if (recording.audioSource === "youtube" && engine !== "worker") {
    throw new Error("Only transcription workers may fetch YouTube audio");
  }
  const row = {
    youtube_id: recording.youtubeId,
    workflow_id: "",
    status: "queued" as const,
    engine,
    audio_source: recording.audioSource,
    model: null,
    archive_item:
      recording.audioSource === "archive" ? recording.archiveItem : null,
    audio_file:
      recording.audioSource === "archive" ? recording.audioFile : null,
    audio_seconds: Math.ceil(recording.audioSeconds ?? 0),
    started_at: now.toISOString(),
    finished_at: null,
    error: null,
    worker_id: null,
    lease_until: null,
    attempts: 0,
    job_run_id: jobRunId,
  };
  await db
    .insertInto("transcription_job")
    .values(row)
    .onConflict((oc) => oc.column("youtube_id").doUpdateSet(row))
    .execute();
  // Waiting for a worker to claim it isn't being stuck.
  if (jobRunId && engine === "worker") {
    await waitJobRun(db, jobRunId, now.toISOString());
  }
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
): Promise<ArchiveQueuedRecording[]> {
  const rows = await db
    .selectFrom("transcription_job")
    .select([
      "youtube_id as youtubeId",
      "archive_item as archiveItem",
      "audio_file as audioFile",
      "audio_seconds as audioSeconds",
      "job_run_id as jobRunId",
    ])
    .where("engine", "=", engine)
    .where("status", "=", "queued")
    .where("audio_source", "=", "archive")
    .orderBy("started_at")
    .limit(limit)
    .execute();
  return rows.map((row) => ({
    youtubeId: row.youtubeId,
    audioSource: "archive" as const,
    archiveItem: row.archiveItem ?? "",
    audioFile: row.audioFile ?? "",
    audioSeconds: row.audioSeconds,
    jobRunId: row.jobRunId,
  }));
}

/**
 * Counts the scan's jobs waiting for a worker or held by one. Recordings an
 * admin asked for, whose runs aren't part of a scan, don't count, so a long
 * list of redos can't keep new recordings out of the queue.
 * @param db The database.
 * @returns How many.
 */
export async function countWorkerBacklog(db: Db): Promise<number> {
  const row = await db
    .selectFrom("transcription_job as j")
    .leftJoin("job_run as r", "r.id", "j.job_run_id")
    .select((eb) => eb.fn.countAll<number>().as("n"))
    .where("j.engine", "=", "worker")
    .where("j.status", "in", ["queued", "running"])
    .where((eb) =>
      eb.or([eb("r.id", "is", null), eb("r.parent_id", "is not", null)]),
    )
    .executeTakeFirstOrThrow();
  return Number(row.n);
}

/** The audio a worker needs to fetch a job. */
export type TranscriptionJobAudio =
  | { audioSource: "archive"; archiveItem: string; audioFile: string }
  | { audioSource: "youtube"; archiveItem: null; audioFile: null };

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
): Promise<TranscriptionJobAudio | undefined> {
  const row = await db
    .selectFrom("transcription_job")
    .select([
      "audio_source as audioSource",
      "archive_item as archiveItem",
      "audio_file as audioFile",
    ])
    .where("youtube_id", "=", youtubeId)
    .where("worker_id", "=", workerId)
    .where("status", "=", "running")
    .executeTakeFirst();
  if (!row) return undefined;
  if (row.audioSource === "archive") {
    return {
      audioSource: "archive",
      archiveItem: row.archiveItem ?? "",
      audioFile: row.audioFile ?? "",
    };
  }
  return { audioSource: "youtube", archiveItem: null, audioFile: null };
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
  if (result.numUpdatedRows === 0n) return undefined;
  await holdLinkedJobRun(db, youtubeId, now, leaseUntil);
  return leaseUntil;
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
    await failTranscriptionJob(db, youtubeId, error, now);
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
  await waitLinkedJobRun(db, youtubeId, now);
  return true;
}

/**
 * Says where a recording's last transcription got its audio.
 * @param job Its last job.
 * @returns The same audio, to queue again.
 */
export function audioOf(job: {
  youtubeId: string;
  audioSource: TranscriptionAudioSource;
  archiveItem: string | null;
  audioFile: string | null;
  audioSeconds: number;
}): QueuedRecording {
  const { youtubeId, audioSource, archiveItem, audioFile, audioSeconds } = job;
  if (audioSource === "youtube") return { youtubeId, audioSource };
  return {
    youtubeId,
    audioSource,
    archiveItem: archiveItem ?? "",
    audioFile: audioFile ?? "",
    audioSeconds,
  };
}
