/**
 * Speech-to-text jobs: which recordings need transcribing, and how
 * many Workers AI audio minutes have been spent this day and month. The
 * worker queue is in `transcription-queue.ts`.
 */
import { sql } from "kysely";

import type { Db } from "./index.ts";
import { completeJobRun, failJobRun } from "./job-runs.ts";
import type { TranscriptionEngine, TranscriptionJobTable } from "./schema.ts";

/** A recording with Archive audio and no captions anywhere. */
export interface TranscriptionCandidate {
  youtubeId: string;
  archiveItem: string;
  audioFile: string;
}

/** Days before a failed job is tried again. */
const RETRY_FAILED_DAYS = 7;

/**
 * Lists recordings to transcribe: the Archive has their audio but no
 * captions, some meeting with that video has no transcript of it, and no job
 * has run for them (or the last one failed a while ago). Newest meetings
 * first, so new recordings go before the backfill.
 * @param db The database.
 * @param options When it is, and how many to return.
 * @param options.now The current time.
 * @param options.limit The most to return.
 * @returns The recordings.
 */
export async function listTranscriptionCandidates(
  db: Db,
  options: { now: Date; limit: number },
): Promise<TranscriptionCandidate[]> {
  const retryBefore = new Date(
    options.now.getTime() - RETRY_FAILED_DAYS * 86_400_000,
  ).toISOString();
  const videoId = sql<string>`json_extract(a.extras, '$.youtubeId')`;
  return await db
    .selectFrom("caption_check as c")
    .innerJoin("artifact as a", (join) =>
      join.on(videoId, "=", sql.ref("c.youtube_id")),
    )
    .innerJoin("meeting as m", "m.id", "a.meeting_id")
    .leftJoin("transcription_job as j", "j.youtube_id", "c.youtube_id")
    .select([
      "c.youtube_id as youtubeId",
      "c.archive_item as archiveItem",
      "c.audio_file as audioFile",
    ])
    .select(({ fn }) => fn.max("m.start_at").as("latest"))
    .where("a.type", "=", "video")
    .where("c.outcome", "=", "no_captions")
    .where("c.archive_item", "is not", null)
    .where("c.audio_file", "is not", null)
    .where((eb) =>
      eb.or([
        eb("j.youtube_id", "is", null),
        eb.and([
          eb("j.status", "=", "failed"),
          eb("j.finished_at", "<", retryBefore),
        ]),
      ]),
    )
    .where(({ not, exists, selectFrom }) =>
      not(
        exists(
          selectFrom("artifact as t")
            .select("t.id")
            .whereRef("t.meeting_id", "=", "a.meeting_id")
            .where("t.type", "=", "transcript"),
        ),
      ),
    )
    .groupBy("c.youtube_id")
    .orderBy("latest", "desc")
    .limit(options.limit)
    .$narrowType<{ archiveItem: string; audioFile: string }>()
    .execute();
}

/** Audio seconds sent to Workers AI so far. */
export interface TranscriptionUsage {
  /** Since midnight UTC, when Workers AI's free allocation resets. */
  daySeconds: number;
  /** Since the first of the month, UTC. */
  monthSeconds: number;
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
  job: Pick<
    TranscriptionJobTable,
    | "youtube_id"
    | "workflow_id"
    | "archive_item"
    | "audio_file"
    | "audio_seconds"
    | "started_at"
  > & {
    engine?: TranscriptionEngine;
    model?: string | null;
    /** The targeted transcription job run this recording fulfills. */
    jobRunId?: string | null;
  },
): Promise<void> {
  const { jobRunId, ...jobFields } = job;
  const row = {
    engine: "workers-ai" as const,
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
