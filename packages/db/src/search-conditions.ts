/**
 * What a search can ask for, as SQL conditions.
 */
import { sql, type RawBuilder } from "kysely";

import type { Db } from "./index.ts";
import { zonedRanges, type ZonedRange } from "./local-dates.ts";
import type { ArtifactType } from "./schema.ts";
import { hasTranscript } from "./transcript-status.ts";

/** What a visitor asked for. Dates are local calendar dates, `YYYY-MM-DD`. */
export interface SearchParams {
  /** The words typed. Double quotes keep a phrase together. */
  query: string;
  bodyId?: string;
  jurisdictionId?: string;
  /** Only results from this meeting. */
  meetingId?: string;
  /** First local date to include. */
  from?: string;
  /** Last local date to include. */
  to?: string;
  /** Only documents of this type. */
  artifactType?: ArtifactType;
  /** Only meetings with a transcript (`yes`), or without one (`no`). */
  transcript?: "yes" | "no";
  /** The current time, UTC ISO 8601, for transcript status. */
  now?: string;
  /** Best match first (default), or the latest meetings first. */
  sort?: "relevance" | "newest";
  /** 1-based. */
  page?: number;
  /** Meetings on a page, or matches when searching one meeting. */
  pageSize?: number;
}

/**
 * Whether an attachment only repeats its agenda item's title, exactly or
 * without the item's outline number ("IX.C. Budget Calendar").
 * @param artifact The SQL alias of the artifact table.
 * @param item The SQL alias of the attachment's agenda item.
 * @returns A condition on both.
 */
export function repeatsItem(
  artifact: string,
  item: string,
): RawBuilder<boolean> {
  const title = sql`lower(trim(${sql.ref(`${artifact}.title`)}))`;
  const full = sql`lower(trim(${sql.ref(`${item}.title`)}))`;
  // An outline number is one word that ends in a full stop.
  return sql<boolean>`(
    ${sql.ref(`${artifact}.type`)} = 'attachment' AND (
      ${title} = ${full} OR (
        instr(${full}, ' ') = instr(${full}, '. ') + 1
        AND ${title} = substr(${full}, instr(${full}, ' ') + 1)
      )
    )
  )`;
}

/**
 * The WHERE conditions for a search: the match and every filter given.
 * Columns refer to the aliases in `matchingRecords` in `search.ts`.
 * @param db The database, to look up meeting time zones for date filters.
 * @param match The FTS5 query.
 * @param params The filters.
 * @returns Conditions to join with AND.
 */
export async function conditions(
  db: Db,
  match: string,
  params: SearchParams,
): Promise<RawBuilder<boolean>[]> {
  const where = [sql<boolean>`search_index MATCH ${match}`];
  if (params.bodyId) {
    where.push(sql<boolean>`EXISTS (
      SELECT 1 FROM meeting_body AS mb
      WHERE mb.meeting_id = m.id AND mb.body_id = ${params.bodyId}
    )`);
  }
  if (params.meetingId) {
    where.push(sql<boolean>`m.id = ${params.meetingId}`);
  }
  if (params.jurisdictionId) {
    where.push(sql<boolean>`EXISTS (
      SELECT 1 FROM meeting_body AS mb
      INNER JOIN body AS b ON b.id = mb.body_id
      WHERE mb.meeting_id = m.id AND b.jurisdiction_id = ${params.jurisdictionId}
    )`);
  }
  if (params.artifactType) {
    where.push(
      sql<boolean>`e.kind = 'artifact' AND a.type = ${params.artifactType}`,
    );
  } else {
    // Its agenda item has every word in its title, so it matches too.
    where.push(sql<boolean>`NOT (
      e.kind = 'artifact' AND a.agenda_item_id IS NOT NULL AND EXISTS (
        SELECT 1 FROM agenda_item AS own
        WHERE own.id = a.agenda_item_id AND ${repeatsItem("a", "own")}
      )
    )`);
  }
  if (params.transcript === "yes") where.push(hasTranscript());
  if (params.transcript === "no") {
    where.push(sql<boolean>`NOT ${hasTranscript()}`);
  }
  if (params.from || params.to) {
    where.push(await localDates(db, params.from, params.to));
  }
  return where;
}

/**
 * Limits meetings to local calendar dates, wherever each was held.
 * @param db The database, to look up the time zones in use.
 * @param from The first date.
 * @param to The last date.
 * @returns A condition on the meeting.
 */
async function localDates(
  db: Db,
  from?: string,
  to?: string,
): Promise<RawBuilder<boolean>> {
  const zones = await db
    .selectFrom("meeting")
    .select("time_zone")
    .distinct()
    .execute();
  return dateCondition(
    zonedRanges(
      zones.map((z) => z.time_zone),
      from,
      to,
    ),
  );
}

/**
 * Matches meetings whose start falls in a range in their own time zone.
 * @param ranges UTC bounds for each time zone.
 * @returns A condition on `m.time_zone` and `m.start_at`.
 */
function dateCondition(ranges: ZonedRange[]): RawBuilder<boolean> {
  if (ranges.length === 0) return sql<boolean>`0`;
  const each = ranges.map(
    (r) => sql`(m.time_zone = ${r.timeZone}
      AND m.start_at >= ${r.start ?? ""}
      AND m.start_at < ${r.end ?? "9999"})`,
  );
  return sql<boolean>`(${sql.join(each, sql` OR `)})`;
}
