/**
 * Speech-to-text jobs: which recordings need transcribing, and how
 * many Workers AI audio minutes have been spent this day and month. The
 * worker queue is in `transcription-queue.ts`.
 */
import { sql } from "kysely";

import type { Db } from "./index.ts";
import { completeJobRun, failJobRun } from "./job-runs.ts";
import type { TranscriptionEngine } from "./schema.ts";

export * from "./transcription-candidates.ts";

/** Audio seconds sent to Workers AI so far. */
export interface TranscriptionUsage {
  /** Since midnight UTC, when Workers AI's free allocation resets. */
  daySeconds: number;
  /** Since the first of the month, UTC. */
  monthSeconds: number;
}

/** An Archive audio job for a cloud transcription engine. */
export interface StartTranscriptionJob {
  youtube_id: string;
  workflow_id: string;
  archive_item: string;
  audio_file: string;
  audio_seconds: number;
  started_at: string;
  engine?: Exclude<TranscriptionEngine, "worker">;
  model?: string | null;
  /** The targeted transcription job run this recording fulfills. */
  jobRunId?: string | null;
}

/**
 * Sums the audio of Workers AI jobs started today and this month (UTC),
 * whatever their outcome: a failed job may still have been billed for the
 * parts it did. Other engines aren't billed by Cloudflare.
 * @param db The database.
 * @param now The current time.
 * @returns Seconds of audio.
 */
export async function getTranscriptionUsage(
  db: Db,
  now: Date,
): Promise<TranscriptionUsage> {
  const iso = now.toISOString();
  const day = `${iso.slice(0, 10)}T00:00:00.000Z`;
  const month = `${iso.slice(0, 7)}-01T00:00:00.000Z`;
  const row = await db
    .selectFrom("transcription_job")
    .select([
      sql<number>`coalesce(sum(CASE WHEN started_at >= ${day} THEN audio_seconds END), 0)`.as(
        "daySeconds",
      ),
      sql<number>`coalesce(sum(audio_seconds), 0)`.as("monthSeconds"),
    ])
    .where("started_at", ">=", month)
    .where("engine", "=", "workers-ai")
    .where("status", "!=", "queued")
    .executeTakeFirstOrThrow();
  return {
    daySeconds: Number(row.daySeconds),
    monthSeconds: Number(row.monthSeconds),
  };
}

/**
 * Records that a job started, replacing an earlier failed one.
 * @param db The database.
 * @param job The job.
 * @returns Nothing.
 */
export async function startTranscriptionJob(
  db: Db,
  job: StartTranscriptionJob,
): Promise<void> {
  const { jobRunId, ...jobFields } = job;
  const row = {
    engine: "workers-ai" as const,
    audio_source: "archive" as const,
    model: null,
    ...jobFields,
    job_run_id: jobRunId ?? null,
    status: "running" as const,
    finished_at: null,
    error: null,
    worker_id: null,
    lease_until: null,
  };
  await db
    .insertInto("transcription_job")
    .values(row)
    .onConflict((oc) => oc.column("youtube_id").doUpdateSet(row))
    .execute();
}

/**
 * Records how a job ended.
 * @param db The database.
 * @param youtubeId The recording.
 * @param outcome Done, or failed with a reason.
 * @param outcome.error Why it failed, if it did.
 * @param outcome.at When it ended.
 * @param outcome.model The model that made the transcript, when done.
 * @param outcome.meetings How many meetings received the transcript.
 * @param outcome.jobRunId The targeted job run to finish, when known.
 * @returns Nothing.
 */
export async function finishTranscriptionJob(
  db: Db,
  youtubeId: string,
  outcome: {
    error?: string;
    at: Date;
    model?: string;
    meetings?: number;
    jobRunId?: string | null | undefined;
  },
): Promise<void> {
  const existing = await db
    .selectFrom("transcription_job")
    .select("job_run_id")
    .where("youtube_id", "=", youtubeId)
    .executeTakeFirst();
  await db
    .updateTable("transcription_job")
    .set({
      status: outcome.error === undefined ? "done" : "failed",
      error: outcome.error?.slice(0, 1000) ?? null,
      finished_at: outcome.at.toISOString(),
      lease_until: null,
      ...(outcome.model ? { model: outcome.model } : {}),
    })
    .where("youtube_id", "=", youtubeId)
    .execute();
  const jobRunId = outcome.jobRunId ?? existing?.job_run_id;
  if (!jobRunId) return;
  const summary = {
    outcome: outcome.error === undefined ? "transcription" : "failed",
    ...(outcome.model ? { model: outcome.model } : {}),
    ...(outcome.meetings === undefined ? {} : { meetings: outcome.meetings }),
  };
  await finishLinkedJobRun(db, jobRunId, summary, outcome);
}

/**
 * Writes a recording job's terminal state onto its targeted job run.
 * @param db The database.
 * @param jobRunId The targeted job run.
 * @param summary The aggregate summary.
 * @param outcome The recording outcome.
 * @returns Nothing.
 */
async function finishLinkedJobRun(
  db: Db,
  jobRunId: string,
  summary: Record<string, unknown>,
  outcome: { error?: string; at: Date },
): Promise<void> {
  const at = outcome.at.toISOString();
  if (outcome.error === undefined) {
    await completeJobRun(db, jobRunId, {
      status: "succeeded",
      summary,
      error: null,
      at,
    });
    return;
  }
  await failJobRun(db, jobRunId, { error: outcome.error, summary, at });
}

/** A video artifact, for attaching a transcript to its meeting. */
export interface VideoRef {
  meetingId: string;
  youtubeId: string;
  sequence: number;
}

/**
 * Lists every meeting's video artifact of one YouTube video.
 * @param db The database.
 * @param youtubeId The video.
 * @returns One per video artifact.
 */
export async function listVideosOf(
  db: Db,
  youtubeId: string,
): Promise<VideoRef[]> {
  const rows = await db
    .selectFrom("artifact")
    .select(["meeting_id as meetingId", "sequence"])
    .where("type", "=", "video")
    .where(sql`json_extract(extras, '$.youtubeId')`, "=", youtubeId)
    .execute();
  return rows.map((r) => Object.assign(r, { youtubeId }));
}
