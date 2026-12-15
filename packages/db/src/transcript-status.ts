/**
 * Where each meeting's transcript stands: which kind it has, or why it has
 * none yet. One SQL expression, so lists, search and the meeting page agree.
 */
import { sql, type RawBuilder } from "kysely";

/**
 * A meeting's transcript, or why it has none:
 * - `official`, `captions`, `machine`: it has one; the best kind is named.
 * - `transcribing`: a speech-to-text job is running on its recording.
 * - `waiting`: it has a recording that's queued for captions or
 *   speech-to-text.
 * - `unavailable`: it has a recording, but no audio of it can be fetched to
 *   transcribe (yet).
 * - `no_recording`: it happened, and no recording has been found.
 * - `upcoming`: it hasn't happened.
 * - `not_held`: it was cancelled or rescheduled.
 */
export type TranscriptStatus =
  | "official"
  | "captions"
  | "machine"
  | "transcribing"
  | "waiting"
  | "unavailable"
  | "no_recording"
  | "upcoming"
  | "not_held";

/** The statuses that mean a meeting has a transcript. */
export const transcribedStatuses: readonly TranscriptStatus[] = [
  "official",
  "captions",
  "machine",
];

/**
 * Whether a meeting has any transcript.
 * @param meeting The SQL alias of the meeting table.
 * @returns A condition on that meeting.
 */
export function hasTranscript(meeting = "m"): RawBuilder<boolean> {
  return sql<boolean>`EXISTS (
    SELECT 1 FROM artifact AS ts_t
    WHERE ts_t.meeting_id = ${sql.ref(`${meeting}.id`)}
      AND ts_t.type = 'transcript'
  )`;
}

/**
 * A meeting's transcript status, as a column.
 * @param now The current time, UTC ISO 8601, to tell upcoming meetings;
 *   defaults to now.
 * @param meeting The SQL alias of the meeting table.
 * @returns A {@link TranscriptStatus} expression.
 */
export function transcriptStatus(
  now = new Date().toISOString(),
  meeting = "m",
): RawBuilder<TranscriptStatus> {
  const id = sql.ref(`${meeting}.id`);
  const startAt = sql.ref(`${meeting}.start_at`);
  const status = sql.ref(`${meeting}.status`);
  const videoId = sql`json_extract(ts_v.extras, '$.youtubeId')`;
  const withOrigin = (origin: RawBuilder<boolean>) => sql<boolean>`EXISTS (
    SELECT 1 FROM artifact AS ts_t
    WHERE ts_t.meeting_id = ${id} AND ts_t.type = 'transcript' AND ${origin}
  )`;
  const recordings = sql`artifact AS ts_v
    WHERE ts_v.meeting_id = ${id} AND ts_v.type IN ('video', 'audio')`;
  return sql<TranscriptStatus>`CASE
    WHEN ${withOrigin(sql`ts_t.origin = 'official'`)} THEN 'official'
    WHEN ${withOrigin(sql`ts_t.origin = 'platform_captions'`)} THEN 'captions'
    WHEN ${withOrigin(sql`1`)} THEN 'machine'
    WHEN ${status} IN ('cancelled', 'rescheduled') THEN 'not_held'
    WHEN ${startAt} > ${now} THEN 'upcoming'
    WHEN EXISTS (
      SELECT 1 FROM ${recordings} AND EXISTS (
        SELECT 1 FROM transcription_job AS ts_j
        WHERE ts_j.youtube_id = ${videoId} AND ts_j.status = 'running'
      )
    ) THEN 'transcribing'
    WHEN EXISTS (
      SELECT 1 FROM ${recordings} AND EXISTS (
        SELECT 1 FROM transcription_job AS ts_j
        WHERE ts_j.youtube_id = ${videoId} AND ts_j.status = 'queued'
      )
    ) THEN 'waiting'
    WHEN EXISTS (
      SELECT 1 FROM ${recordings} AND ${videoId} IS NOT NULL AND (
        NOT EXISTS (
          SELECT 1 FROM caption_check AS ts_c
          WHERE ts_c.youtube_id = ${videoId}
            AND ts_c.outcome IN ('no_captions', 'not_archived')
            AND ts_c.audio_file IS NULL
        )
        OR EXISTS (
          SELECT 1 FROM app_meta AS ts_e
          WHERE ts_e.key = 'transcription_engine' AND ts_e.value = 'worker'
        )
      )
    ) THEN 'waiting'
    WHEN EXISTS (SELECT 1 FROM ${recordings}) THEN 'unavailable'
    ELSE 'no_recording'
  END`;
}
