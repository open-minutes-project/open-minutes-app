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
  /** Only records first found at or after this time, UTC ISO 8601. */
  foundAfter?: string;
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
 * The records that match, with the aliases `conditions` refers to.
 * @param where Conditions to join with AND.
 * @returns The FROM and WHERE of a SELECT.
 */
export function matchingRecords(where: RawBuilder<boolean>[]) {
  return sql`
    FROM search_index
    INNER JOIN search_entry AS e ON e.id = search_index.rowid
    INNER JOIN meeting AS m ON m.id = e.meeting_id
    LEFT JOIN artifact AS a ON a.id = e.record_id AND e.kind = 'artifact'
    WHERE ${sql.join(where, sql` AND `)}
  `;
}

/**
 * The WHERE conditions for a search: the match and every filter given.
 * Columns refer to the aliases in `matchingRecords`.
 * @param dates The same local date limits used to count available records.
 * @param match The FTS5 query.
 * @param params The filters.
 * @returns Conditions to join with AND.
 */
export function conditions(
  dates: RawBuilder<boolean> | undefined,
  match: string,
  params: SearchParams,
): RawBuilder<boolean>[] {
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
    // Its agenda item has every word in its title, so it matches too, unless
    // it was found too early.
    where.push(sql<boolean>`NOT (
      e.kind = 'artifact' AND a.agenda_item_id IS NOT NULL AND EXISTS (
        SELECT 1 FROM agenda_item AS own
        WHERE own.id = a.agenda_item_id AND ${repeatsItem("a", "own")}
          AND own.created_at >= ${params.foundAfter ?? ""}
      )
    )`);
  }
  if (params.transcript === "yes") where.push(hasTranscript());
  if (params.transcript === "no") {
    where.push(sql<boolean>`NOT ${hasTranscript()}`);
  }
  if (params.foundAfter) where.push(foundAfter(params.foundAfter));
  if (dates) where.push(dates);
  return where;
}

/**
 * Matches records by when they were first found, not by their meeting's date.
 * A transcript keeps its artifact when it's made again, so that isn't new.
 * @param time UTC ISO 8601.
 * @returns A condition on the matching record.
 */
function foundAfter(time: string): RawBuilder<boolean> {
  return sql<boolean>`CASE e.kind
    WHEN 'meeting' THEN m.created_at
    WHEN 'artifact' THEN a.created_at
    ELSE (SELECT created_at FROM agenda_item WHERE id = e.record_id)
  END >= ${time}`;
}

/**
 * Limits meetings to local calendar dates, wherever each was held.
 * @param db The database, to look up the time zones in use.
 * @param from The first date.
 * @param to The last date.
 * @returns A condition on the meeting.
 */
export async function localDates(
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
