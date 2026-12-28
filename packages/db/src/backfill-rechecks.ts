/**
 * Weekly rechecks: a backfill of each source's last six months, started by
 * the ingest Worker. Routine runs re-read only the lookback window (30 days
 * by default), and bodies often post minutes or replace files after that.
 */
import type { Selectable } from "kysely";

import { addDays, type BackfillRange } from "./backfill-plan.ts";
import type { Db } from "./index.ts";
import type { SourceTable } from "./schema-imports.ts";
import { newTypeId } from "./typeid.ts";

/** How far back a recheck reads. */
export const RECHECK_DAYS = 180;

/** Days between a source's rechecks. */
export const RECHECK_EVERY_DAYS = 7;

/** Rechecks started at a time, so they spread over the week. */
export const RECHECKS_PER_ROUND = 2;

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * The dates a source's recheck covers: from six months ago up to the routine
 * runs' window, within the source's own date limits. A source with no
 * earliest date goes back only as far as its routine runs have, so a recheck
 * never imports history nobody asked for.
 * @param source The source.
 * @param now The current time.
 * @returns The dates, or null when there is nothing older to recheck.
 */
export function recheckRange(
  source: Pick<
    Selectable<SourceTable>,
    "lookback_days" | "earliest_date" | "latest_date" | "created_at"
  >,
  now: Date,
): BackfillRange | null {
  const today = now.toISOString().slice(0, 10);
  const oldest = addDays(today, -RECHECK_DAYS);
  const earliest =
    source.earliest_date ??
    addDays(source.created_at.slice(0, 10), -source.lookback_days);
  const newest = addDays(today, -source.lookback_days - 1);
  const latest = source.latest_date ?? newest;
  const from = earliest > oldest ? earliest : oldest;
  const to = latest < newest ? latest : newest;
  return from <= to ? { from, to } : null;
}

/**
 * Sources that are on, have imported before, have no backfill open and
 * haven't started a recheck this week, longest without one first.
 * @param db The database.
 * @param now The current time.
 * @returns The sources.
 */
async function dueSources(db: Db, now: Date) {
  // An hour's slack: a round can start a little earlier than last week's.
  const since = new Date(
    now.getTime() - RECHECK_EVERY_DAYS * DAY_MS + 3_600_000,
  ).toISOString();
  const rows = await db
    .selectFrom("source as s")
    .leftJoin("source_backfill as b", (join) =>
      join.onRef("b.source_id", "=", "s.id").on("b.recheck", "=", 1),
    )
    .select([
      "s.id",
      "s.lookback_days",
      "s.earliest_date",
      "s.latest_date",
      "s.created_at",
    ])
    .select((eb) => eb.fn.max("b.created_at").as("rechecked_at"))
    .where("s.enabled", "=", 1)
    .where("s.last_success_at", "is not", null)
    .where(({ not, exists, selectFrom }) =>
      not(
        exists(
          selectFrom("source_backfill as open")
            .select("open.id")
            .whereRef("open.source_id", "=", "s.id")
            .where("open.status", "in", ["active", "paused"]),
        ),
      ),
    )
    .groupBy("s.id")
    .orderBy("rechecked_at")
    .orderBy("s.id")
    .execute();
  return rows.filter((r) => !r.rechecked_at || r.rechecked_at <= since);
}

/**
 * Starts the rechecks that are due, a couple at a time. Each is an ordinary
 * backfill from there on: chunked, resumable, and paused with backfills. A
 * source's earlier failed recheck is closed, since the new one covers it.
 * @param db The database.
 * @param now The current time.
 * @returns The new backfills' IDs.
 */
export async function startDueRechecks(db: Db, now: Date): Promise<string[]> {
  const at = now.toISOString();
  const due = (await dueSources(db, now))
    .flatMap((source) => {
      const range = recheckRange(source, now);
      return range ? [{ sourceId: source.id, range }] : [];
    })
    .slice(0, RECHECKS_PER_ROUND);
  if (due.length === 0) return [];
  await db
    .updateTable("source_backfill")
    .set({ status: "cancelled", updated_at: at })
    .where("recheck", "=", 1)
    .where("status", "=", "failed")
    .where(
      "source_id",
      "in",
      due.map((d) => d.sourceId),
    )
    .execute();
  const rows = due.map(({ sourceId, range }) => ({
    id: newTypeId("source_backfill"),
    source_id: sourceId,
    range_from: range.from,
    range_to: range.to,
    cursor: range.to,
    recheck: 1,
    created_at: at,
    updated_at: at,
  }));
  await db.insertInto("source_backfill").values(rows).execute();
  return rows.map((r) => r.id);
}
