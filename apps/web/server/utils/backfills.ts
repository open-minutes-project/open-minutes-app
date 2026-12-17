/**
 * Admin backfills (issue #143): checking the dates an admin asks for, and
 * queueing a backfill's next chunk for the ingest Worker, which queues the
 * rest itself.
 */
import { createBackfillChunkJob, failJobRun, type Db } from "@pma/db";
import type { H3Event } from "h3";
import { z } from "zod";

import { jobQueueBindings } from "./job-queue";

/** The earliest date a backfill may start: older records are rare online. */
export const BACKFILL_FLOOR = "1990-01-01";

const isoDate = z.iso.date("Enter a date as YYYY-MM-DD");

const backfillForm = z.strictObject({
  from: isoDate,
  to: isoDate,
});

/**
 * Checks the dates an admin asked to backfill.
 * @param body The request body.
 * @param today Today's date, `YYYY-MM-DD`.
 * @returns The range, or the problems to show.
 */
export function checkBackfillRange(
  body: unknown,
  today: string,
): { ok: true; from: string; to: string } | { ok: false; issues: string[] } {
  const parsed = backfillForm.safeParse(body);
  if (!parsed.success) {
    return { ok: false, issues: parsed.error.issues.map((i) => i.message) };
  }
  const { from, to } = parsed.data;
  const issues: string[] = [];
  if (from > to) issues.push("The start date must be on or before the end");
  if (to > today) issues.push("The end date can't be in the future");
  if (from < BACKFILL_FLOOR) {
    issues.push(`The start date can't be before ${BACKFILL_FLOOR}`);
  }
  return issues.length > 0 ? { ok: false, issues } : { ok: true, from, to };
}

/**
 * Queues a backfill's next chunk now. Nothing is queued when the backfill
 * isn't active or already has a chunk in flight.
 * @param event The current request.
 * @param db The database.
 * @param backfillId The backfill.
 * @returns The chunk's job run ID, or null.
 */
export async function queueAdminBackfillChunk(
  event: H3Event,
  db: Db,
  backfillId: string,
): Promise<string | null> {
  const { d1, queue } = jobQueueBindings(event);
  const message = await createBackfillChunkJob(
    d1,
    db,
    backfillId,
    new Date().toISOString(),
  );
  if (!message) return null;
  try {
    await queue.sendBatch([{ body: message }]);
  } catch (error) {
    // The hourly cron queues it instead.
    await failJobRun(db, message.jobRunId, {
      error: "Couldn't queue backfill chunk: " + String(error),
      at: new Date().toISOString(),
    });
    return null;
  }
  return message.jobRunId;
}
