/** A source's backfills as the admin source page shows them. */
import { sql } from "kysely";

import { backfillProgress, rangeDays } from "./backfill-plan.ts";
import type { Db } from "./index.ts";
import { ACTIVE_JOB_STATUSES } from "./job-run-types.ts";
import type { BackfillStatus } from "./schema-imports.ts";

/** One backfill, with its progress. */
export interface BackfillSummary {
  id: string;
  rangeFrom: string;
  rangeTo: string;
  /** The newest date not yet imported. */
  cursor: string;
  /** Days the next chunk covers. */
  chunkDays: number;
  status: BackfillStatus;
  /** From 0 to 1: how much of the range is imported. */
  progress: number;
  /** Days in the range. */
  totalDays: number;
  /** Whether a chunk is queued or running now. */
  chunkActive: boolean;
  chunksDone: number;
  meetingsCreated: number;
  meetingsUpdated: number;
  meetingsFailed: number;
  lastError: string | null;
  /** The admin who started it; null when a migration did. */
  requestedBy: string | null;
  createdAt: string;
  updatedAt: string;
  finishedAt: string | null;
}

/**
 * Lists a source's backfills, newest first.
 * @param db The database.
 * @param sourceId The source.
 * @param limit How many.
 * @returns The backfills.
 */
export async function listSourceBackfills(
  db: Db,
  sourceId: string,
  limit = 10,
): Promise<BackfillSummary[]> {
  const rows = await db
    .selectFrom("source_backfill as b")
    .leftJoin("auth_user as u", "u.id", "b.requested_by")
    .selectAll("b")
    .select(["u.name as requesterName", "u.email as requesterEmail"])
    .select((eb) =>
      eb
        .exists(
          eb
            .selectFrom("job_run as j")
            .select("j.id")
            .whereRef("j.dedup_key", "=", sql<string>`'backfill:' || b.id`)
            .where("j.status", "in", ACTIVE_JOB_STATUSES),
        )
        .as("chunkActive"),
    )
    .where("b.source_id", "=", sourceId)
    .orderBy("b.created_at", "desc")
    .limit(limit)
    .execute();
  return rows.map((r) => ({
    id: r.id,
    rangeFrom: r.range_from,
    rangeTo: r.range_to,
    cursor: r.cursor,
    chunkDays: r.chunk_days,
    status: r.status,
    progress: backfillProgress(r),
    totalDays: rangeDays({ from: r.range_from, to: r.range_to }),
    chunkActive: Boolean(r.chunkActive),
    chunksDone: r.chunks_done,
    meetingsCreated: r.meetings_created,
    meetingsUpdated: r.meetings_updated,
    meetingsFailed: r.meetings_failed,
    lastError: r.last_error,
    requestedBy: r.requesterName || r.requesterEmail || null,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
    finishedAt: r.finished_at,
  }));
}
