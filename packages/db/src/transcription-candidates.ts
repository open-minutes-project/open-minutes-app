import { sql } from "kysely";

import type { Db } from "./index.ts";

/** A recording with Archive audio that may need speech-to-text. */
export interface TranscriptionCandidate {
  youtubeId: string;
  archiveItem: string;
  audioFile: string;
}

/** Days before a failed job is tried again. */
const RETRY_FAILED_DAYS = 7;

/**
 * Allows a recording with no prior job or with an old failed job.
 * @param retryBefore Failed jobs older than this may run again.
 * @returns A Kysely filter.
 */
function jobEligible(retryBefore: string) {
  return sql<boolean>`(
    j.youtube_id IS NULL OR (j.status = 'failed' AND j.finished_at < ${retryBefore})
  )`;
}

/**
 * Excludes meetings with a transcript that should stop speech-to-text.
 * @param includeCaptions Whether automatic captions leave it eligible.
 * @returns A Kysely filter.
 */
function noBlockingTranscript(includeCaptions: boolean) {
  const captionsDoNotBlock = includeCaptions
    ? sql`AND NOT (
        t.origin = 'platform_captions'
        OR (t.origin = 'machine' AND tt.model IS NULL)
      )`
    : sql``;
  return sql<boolean>`NOT EXISTS (
    SELECT 1 FROM artifact AS t
    LEFT JOIN transcript AS tt ON tt.artifact_id = t.id
    WHERE t.meeting_id = a.meeting_id
      AND t.type = 'transcript'
      ${captionsDoNotBlock}
  )`;
}

/**
 * Builds the query for recordings due speech-to-text.
 * @param db The database.
 * @param options Retry cutoff, limit, and whether captions block candidates.
 * @param options.retryBefore Failed jobs older than this may run again.
 * @param options.limit The most recordings to return.
 * @param options.includeCaptions Whether captioned recordings qualify.
 * @returns The query, ready to execute.
 */
function candidateQuery(
  db: Db,
  options: {
    retryBefore: string;
    limit: number;
    includeCaptions: boolean;
  },
) {
  const videoId = sql<string>`json_extract(a.extras, '$.youtubeId')`;
  return db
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
    .where((eb) =>
      options.includeCaptions
        ? eb("c.outcome", "in", ["no_captions", "captions"])
        : eb("c.outcome", "=", "no_captions"),
    )
    .where("c.archive_item", "is not", null)
    .where("c.audio_file", "is not", null)
    .where(jobEligible(options.retryBefore))
    .where(noBlockingTranscript(options.includeCaptions))
    .groupBy("c.youtube_id")
    .orderBy("latest", "desc")
    .limit(options.limit)
    .$narrowType<{ archiveItem: string; audioFile: string }>();
}

/**
 * Lists recordings to transcribe: the Archive has their audio, some meeting
 * with that video has no blocking transcript, and no job has run for them (or
 * the last one failed a while ago). Cloud engines only consider recordings
 * without captions; a transcription worker can also transcribe captioned
 * recordings. Newest meetings first, so new recordings go before the backfill.
 * @param db The database.
 * @param options When it is, and how many to return.
 * @param options.now The current time.
 * @param options.limit The most to return.
 * @param options.includeCaptions Whether automatic captions should still leave
 *   the recording eligible for speech-to-text.
 * @returns The recordings.
 */
export async function listTranscriptionCandidates(
  db: Db,
  options: {
    now: Date;
    limit: number;
    includeCaptions?: boolean;
  },
): Promise<TranscriptionCandidate[]> {
  const retryBefore = new Date(
    options.now.getTime() - RETRY_FAILED_DAYS * 86_400_000,
  ).toISOString();
  return await candidateQuery(db, {
    retryBefore,
    limit: options.limit,
    includeCaptions: Boolean(options.includeCaptions),
  }).execute();
}
