/** Marks a recording transcription failed and finishes its targeted job run. */
import type { Db } from "./index.ts";
import { failJobRun } from "./job-runs.ts";

/**
 * Marks a recording job failed and finishes its targeted run, if linked.
 * @param db The database.
 * @param youtubeId The recording.
 * @param error Why it failed.
 * @param now The current time.
 * @returns Nothing.
 */
export async function failTranscriptionJob(
  db: Db,
  youtubeId: string,
  error: string,
  now: Date,
): Promise<void> {
  const job = await db
    .selectFrom("transcription_job")
    .select("job_run_id")
    .where("youtube_id", "=", youtubeId)
    .executeTakeFirst();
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
  if (job?.job_run_id) {
    await failJobRun(db, job.job_run_id, {
      error,
      summary: { outcome: "failed" },
      at: now.toISOString(),
    });
  }
}
