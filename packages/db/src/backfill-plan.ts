/**
 * How a backfill moves through a source's history (issue #143): which dates
 * the next chunk covers, and where the backfill stands after a chunk ran.
 * Pure functions, so the rules are unit-tested apart from the queue.
 */
import type { BackfillStatus } from "./schema-imports.ts";

/** The first chunk's length, in days. */
export const BACKFILL_START_DAYS = 90;

/** The longest chunk, in days. */
export const BACKFILL_MAX_DAYS = 365;

/** Chunks in a row that may fail to list before the backfill fails. */
export const BACKFILL_FAILURE_LIMIT = 3;

/** Seconds between one chunk finishing and the next starting. */
export const BACKFILL_SPACING_SECONDS = 120;

/** Inclusive dates, `YYYY-MM-DD`. */
export interface BackfillRange {
  from: string;
  to: string;
}

/** The parts of a backfill that decide its next chunk. */
export interface BackfillPosition {
  range_from: string;
  cursor: string;
  chunk_days: number;
  status: BackfillStatus;
  failures: number;
}

/** What one chunk's import did. */
export interface ChunkOutcome {
  /** The import run's status. */
  status: "succeeded" | "partial" | "failed" | "running";
  /** Meetings the run had no time left for. */
  meetingsDeferred: number;
  meetingsCreated: number;
  meetingsUpdated: number;
  meetingsFailed: number;
  /** The run's first error, if any. */
  error: string | null;
  /** How long the run took, and how long it could have. */
  durationMs: number;
  budgetMs: number;
}

/** The fields a chunk changes on its backfill. */
export interface BackfillAdvance {
  cursor: string;
  chunk_days: number;
  status: BackfillStatus;
  failures: number;
  /** Added to the backfill's counters. */
  chunksDone: number;
  meetingsCreated: number;
  meetingsUpdated: number;
  meetingsFailed: number;
  last_error: string | null;
  /** Set when the backfill ends. */
  finished: boolean;
}

/**
 * Moves a date by whole days.
 * @param date `YYYY-MM-DD`.
 * @param days Days to add; negative moves back.
 * @returns `YYYY-MM-DD`.
 */
export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/**
 * Counts the days in an inclusive range.
 * @param range The dates.
 * @returns Days, at least 0.
 */
export function rangeDays(range: BackfillRange): number {
  const ms = Date.parse(range.to) - Date.parse(range.from);
  return Math.max(0, Math.round(ms / 86_400_000) + 1);
}

/**
 * The dates the next chunk covers: `chunk_days` ending at the cursor, never
 * before the backfill's start.
 * @param b The backfill.
 * @returns The chunk, or undefined when nothing is left.
 */
export function backfillChunk(
  b: Pick<BackfillPosition, "range_from" | "cursor" | "chunk_days">,
): BackfillRange | undefined {
  if (b.cursor < b.range_from) return undefined;
  const start = addDays(b.cursor, 1 - b.chunk_days);
  return { from: start < b.range_from ? b.range_from : start, to: b.cursor };
}

/**
 * Where a backfill stands after a chunk that couldn't list its meetings (or
 * whose every meeting failed): the same chunk is tried again, until too many
 * fail in a row.
 * @param b The backfill.
 * @param outcome The chunk's run.
 * @returns The changes.
 */
function afterFailure(
  b: BackfillPosition,
  outcome: ChunkOutcome,
): BackfillAdvance {
  const failures = b.failures + 1;
  const failed = failures >= BACKFILL_FAILURE_LIMIT;
  return {
    ...unchanged(b),
    failures,
    status: failed ? "failed" : b.status,
    last_error: outcome.error ?? "the chunk's import failed",
    finished: failed,
  };
}

/**
 * The backfill as it is, with nothing to add.
 * @param b The backfill.
 * @returns Changes that change nothing.
 */
function unchanged(b: BackfillPosition): BackfillAdvance {
  return {
    cursor: b.cursor,
    chunk_days: b.chunk_days,
    status: b.status,
    failures: b.failures,
    chunksDone: 0,
    meetingsCreated: 0,
    meetingsUpdated: 0,
    meetingsFailed: 0,
    last_error: null,
    finished: false,
  };
}

/**
 * Where a backfill stands after a chunk ran out of time: the same end date
 * again with half the days. A single day that doesn't fit fails the
 * backfill, since it can't be split further.
 * @param b The backfill.
 * @param outcome The chunk's run.
 * @returns The changes.
 */
function afterTimeout(
  b: BackfillPosition,
  outcome: ChunkOutcome,
): BackfillAdvance {
  const counts = {
    meetingsCreated: outcome.meetingsCreated,
    meetingsUpdated: outcome.meetingsUpdated,
    meetingsFailed: outcome.meetingsFailed,
  };
  if (b.chunk_days <= 1) {
    return {
      ...unchanged(b),
      ...counts,
      status: "failed",
      last_error: `one day's meetings (${b.cursor}) didn't fit in one run`,
      finished: true,
    };
  }
  return {
    ...unchanged(b),
    ...counts,
    chunk_days: Math.ceil(b.chunk_days / 2),
    failures: 0,
  };
}

/**
 * Where a backfill stands after one of its chunks ran.
 * @param b The backfill before the chunk.
 * @param chunk The dates the chunk covered.
 * @param outcome What its import did.
 * @returns The changes to save.
 */
export function advanceBackfill(
  b: BackfillPosition,
  chunk: BackfillRange,
  outcome: ChunkOutcome,
): BackfillAdvance {
  if (outcome.status === "failed") return afterFailure(b, outcome);
  if (outcome.meetingsDeferred > 0) return afterTimeout(b, outcome);
  const cursor = addDays(chunk.from, -1);
  const done = cursor < b.range_from;
  const quick = outcome.durationMs * 4 < outcome.budgetMs;
  return {
    cursor,
    chunk_days: quick
      ? Math.min(BACKFILL_MAX_DAYS, b.chunk_days * 2)
      : b.chunk_days,
    status: done ? "done" : b.status,
    failures: 0,
    chunksDone: 1,
    meetingsCreated: outcome.meetingsCreated,
    meetingsUpdated: outcome.meetingsUpdated,
    meetingsFailed: outcome.meetingsFailed,
    last_error: outcome.meetingsFailed > 0 ? outcome.error : null,
    finished: done,
  };
}

/**
 * How much of a backfill's range is imported, as a fraction.
 * @param b The backfill's range and cursor.
 * @param b.range_from Its first date.
 * @param b.range_to Its last date.
 * @param b.cursor The newest date not yet imported.
 * @returns From 0 to 1.
 */
export function backfillProgress(b: {
  range_from: string;
  range_to: string;
  cursor: string;
}): number {
  const total = rangeDays({ from: b.range_from, to: b.range_to });
  if (total === 0 || b.cursor < b.range_from) return 1;
  const left = rangeDays({ from: b.range_from, to: b.cursor });
  return Math.min(1, Math.max(0, (total - left) / total));
}
