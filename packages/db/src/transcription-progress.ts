/**
 * Keeps a transcription's job run in step with its transcription job
 * (issue #144): a worker's claim and lease renewals count as progress, and
 * a job back in the queue is waiting on purpose, not stuck.
 */
import type { Db } from "./index.ts";
import { waitJobRun } from "./job-run-progress.ts";

/** How long past a worker's lease its run may go quiet before it's stuck. */
export const WORKER_LEASE_GRACE_MS = 15 * 60_000;

/**
 * Finds the job run a recording's transcription job fulfills.
 * @param db The database.
 * @param youtubeId The recording.
 * @returns The run, or null.
 */
async function linkedJobRun(db: Db, youtubeId: string): Promise<string | null> {
  const row = await db
    .selectFrom("transcription_job")
    .select("job_run_id")
    .where("youtube_id", "=", youtubeId)
    .executeTakeFirst();
  return row?.job_run_id ?? null;
}

/**
 * Marks a recording's job run as running while a worker holds the job, due
 * to report again shortly after the worker's lease ends.
 * @param db The database.
 * @param youtubeId The recording.
 * @param now The current time.
 * @param leaseUntil The worker's lease end, ISO 8601.
 * @returns Nothing.
 */
export async function holdLinkedJobRun(
  db: Db,
  youtubeId: string,
  now: Date,
  leaseUntil: string,
): Promise<void> {
  const id = await linkedJobRun(db, youtubeId);
  if (!id) return;
  const at = now.toISOString();
  await db
    .updateTable("job_run")
    .set((eb) => ({
      status: "running",
      started_at: eb.fn.coalesce("started_at", eb.val(at)),
      heartbeat_at: at,
      deadline_at: new Date(
        Date.parse(leaseUntil) + WORKER_LEASE_GRACE_MS,
      ).toISOString(),
    }))
    .where("id", "=", id)
    .where("status", "in", ["queued", "running"])
    .execute();
}

/**
 * Marks a recording's job run as waiting for a worker, so it isn't stuck.
 * @param db The database.
 * @param youtubeId The recording.
 * @param now The current time.
 * @returns Nothing.
 */
export async function waitLinkedJobRun(
  db: Db,
  youtubeId: string,
  now: Date,
): Promise<void> {
  const id = await linkedJobRun(db, youtubeId);
  if (id) await waitJobRun(db, id, now.toISOString());
}
