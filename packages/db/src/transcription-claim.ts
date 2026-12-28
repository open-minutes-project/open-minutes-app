/** Capability-aware worker claims and Archive preference. */
import { sql } from "kysely";

import type { Db } from "./index.ts";
import type { TranscriptionAudioSource } from "./schema.ts";
import { failTranscriptionJob } from "./transcription-failure.ts";
import { holdLinkedJobRun } from "./transcription-progress.ts";
import {
  WORKER_LEASE_MS,
  WORKER_MAX_ATTEMPTS,
  type TranscriptionJobAudio,
} from "./transcription-queue.ts";

/** A job a worker has claimed. */
export type ClaimedJob = TranscriptionJobAudio & {
  youtubeId: string;
  audioSeconds: number;
  leaseUntil: string;
};

/** Days a meeting counts as recent, so its recording goes before older ones. */
const RECENT_DAYS = 30;

/**
 * Selects the preferred waiting worker job, or one whose lease ran out.
 * @param db The database.
 * @param iso The current time.
 * @param supportedSources The audio sources this worker understands.
 * @returns The claim subquery.
 */
function nextWorkerJob(
  db: Db,
  iso: string,
  supportedSources: readonly TranscriptionAudioSource[],
) {
  const recent = new Date(
    Date.parse(iso) - RECENT_DAYS * 86_400_000,
  ).toISOString();
  return (
    db
      .selectFrom("transcription_job")
      .select("youtube_id")
      .where("engine", "=", "worker")
      .where("audio_source", "in", supportedSources)
      .where((eb) =>
        eb.or([
          eb("status", "=", "queued"),
          eb.and([eb("status", "=", "running"), eb("lease_until", "<", iso)]),
        ]),
      )
      // Recordings with no speech-to-text yet go before ones being redone.
      .orderBy(
        sql`youtube_id IN (
        SELECT json_extract(a.extras, '$.youtubeId') FROM artifact AS a
        INNER JOIN transcript AS t ON t.artifact_id = a.id
        WHERE a.type = 'transcript' AND t.model IS NOT NULL
      )`,
      )
      // Then recent meetings go before older ones, such as a backfill.
      .orderBy(
        sql`CASE WHEN youtube_id IN (
        SELECT json_extract(v.extras, '$.youtubeId') FROM artifact AS v
        INNER JOIN meeting AS m ON m.id = v.meeting_id
        WHERE v.type = 'video' AND m.start_at > ${recent}
      ) THEN 0 ELSE 1 END`,
      )
      .orderBy(sql`CASE audio_source WHEN 'archive' THEN 0 ELSE 1 END`)
      .orderBy("started_at")
      .limit(1)
  );
}

/**
 * Narrows the nullable Archive columns using the database source constraint.
 * @param row The row returned by a claim or held-job query.
 * @returns The audio fields for its source.
 */
function jobAudio(row: {
  audioSource: TranscriptionAudioSource;
  archiveItem: string | null;
  audioFile: string | null;
}): TranscriptionJobAudio {
  return row.audioSource === "archive"
    ? {
        audioSource: "archive",
        archiveItem: row.archiveItem ?? "",
        audioFile: row.audioFile ?? "",
      }
    : { audioSource: "youtube", archiveItem: null, audioFile: null };
}

/**
 * Hands the preferred waiting worker job to a worker. Recordings without a
 * machine transcript come before ones being redone, then recent meetings before
 * older ones, then Archive audio before YouTube; unsupported sources are
 * skipped.
 * @param db The database.
 * @param workerId The worker.
 * @param now The current time.
 * @param supportedSources The audio sources this worker understands.
 * @returns The job, or undefined if none is waiting.
 */
export async function claimWorkerJob(
  db: Db,
  workerId: string,
  now: Date,
  supportedSources: readonly TranscriptionAudioSource[] = ["archive"],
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
    .where("youtube_id", "=", nextWorkerJob(db, iso, supportedSources))
    .returning([
      "youtube_id as youtubeId",
      "audio_source as audioSource",
      "archive_item as archiveItem",
      "audio_file as audioFile",
      "audio_seconds as audioSeconds",
      "attempts",
    ])
    .executeTakeFirst();
  if (!row) return undefined;
  if (row.attempts > WORKER_MAX_ATTEMPTS) {
    await failTranscriptionJob(
      db,
      row.youtubeId,
      "Workers gave up on it too often",
      now,
    );
    return await claimWorkerJob(db, workerId, now, supportedSources);
  }
  await holdLinkedJobRun(db, row.youtubeId, now, leaseUntil);
  return {
    ...jobAudio(row),
    youtubeId: row.youtubeId,
    audioSeconds: row.audioSeconds,
    leaseUntil,
  };
}
