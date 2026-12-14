/**
 * Full-text search over meetings, agenda items, document titles and
 * transcripts. The index is kept up to date by triggers in
 * `migrations/0006_search.sql`.
 */
import { sql, type RawBuilder } from "kysely";

import type { Db } from "./index.ts";
import { zonedRanges, type ZonedRange } from "./local-dates.ts";
import type { ArtifactType, SearchEntryKind } from "./schema.ts";
import {
  close,
  open,
  toMatchQuery,
  toSegments,
  type TextSegment,
} from "./search-text.ts";
import {
  hasTranscript,
  transcriptStatus,
  type TranscriptStatus,
} from "./transcript-status.ts";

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
  pageSize?: number;
}

export interface SearchResult {
  kind: SearchEntryKind;
  /** The matched record's TypeID. */
  id: string;
  /** The title, split into matched and unmatched runs. */
  title: TextSegment[];
  /**
   * An excerpt around the matches, from an agenda item's description or a
   * transcript's text.
   */
  excerpt: TextSegment[] | null;
  /** The agenda's own label, such as "VI.C.2", for agenda items. */
  agendaNumber: string | null;
  /** The document's type, for documents. */
  artifactType: ArtifactType | null;
  /** The agenda item a document belongs to, if any. */
  agendaItemId: string | null;
  meeting: {
    id: string;
    title: string;
    startAt: string;
    timeZone: string;
    /** The convening body's name. */
    bodyName: string | null;
    /** Whether it has a transcript, or why not. */
    transcript: TranscriptStatus;
  };
}

export interface SearchResults {
  /** Matches across all pages. */
  total: number;
  page: number;
  pageSize: number;
  results: SearchResult[];
}

/**
 * Searches meeting titles, agenda items and document titles.
 * @param db The database.
 * @param params The query, filters and page.
 * @returns One page of results, best first, with the total.
 */
export async function search(
  db: Db,
  params: SearchParams,
): Promise<SearchResults> {
  const page = Math.max(1, Math.floor(params.page ?? 1));
  const pageSize = params.pageSize ?? 20;
  const match = toMatchQuery(params.query);
  if (!match) return { total: 0, page, pageSize, results: [] };

  const base = matchingRecords(db, await conditions(db, match, params));

  const [count, rows] = await Promise.all([
    base
      .select(({ fn }) => fn.countAll<number>().as("total"))
      .executeTakeFirstOrThrow(),
    base
      .select([
        "e.kind",
        "e.record_id as id",
        sql<string>`highlight(search_index, 0, ${open}, ${close})`.as("title"),
        sql<
          string | null
        >`snippet(search_index, 1, ${open}, ${close}, '…', 32)`.as("excerpt"),
        "ai.number as agendaNumber",
        "a.type as artifactType",
        "a.agenda_item_id as agendaItemId",
        "m.id as meetingId",
        "m.title as meetingTitle",
        "m.start_at as startAt",
        "m.time_zone as timeZone",
        conveningBodyName.as("bodyName"),
        transcriptStatus(params.now).as("transcript"),
      ])
      .$call((q) =>
        params.sort === "newest"
          ? q.orderBy("m.start_at", "desc").orderBy(relevance)
          : q.orderBy(relevance).orderBy("m.start_at", "desc"),
      )
      .orderBy("e.id")
      .limit(pageSize)
      .offset((page - 1) * pageSize)
      .execute(),
  ]);
  return {
    total: Number(count.total),
    page,
    pageSize,
    results: rows.map((row) => toResult(row)),
  };
}

/**
 * Indexed records meeting some conditions, joined to their meeting and, for
 * agenda items and documents, their own row.
 * @param db The database.
 * @param where Conditions to join with AND, from {@link conditions}.
 * @returns A query to select from.
 */
function matchingRecords(db: Db, where: RawBuilder<boolean>[]) {
  return db
    .selectFrom("search_index")
    .innerJoin("search_entry as e", "e.id", "search_index.rowid")
    .innerJoin("meeting as m", "m.id", "e.meeting_id")
    .leftJoin("agenda_item as ai", (join) =>
      join.onRef("ai.id", "=", "e.record_id").on("e.kind", "=", "agenda_item"),
    )
    .leftJoin("artifact as a", (join) =>
      join.onRef("a.id", "=", "e.record_id").on("e.kind", "=", "artifact"),
    )
    .where(sql<boolean>`${sql.join(where, sql` AND `)}`);
}

// Matches in a title count ten times those in a description.
const relevance = sql`bm25(search_index, 10.0, 1.0)`;

const conveningBodyName = sql<string | null>`(
  SELECT b.name FROM meeting_body AS mb
  INNER JOIN body AS b ON b.id = mb.body_id
  WHERE mb.meeting_id = m.id
  ORDER BY mb.position LIMIT 1
)`;

/**
 * The WHERE conditions for a search: the match and every filter given.
 * Columns refer to the aliases in {@link search}.
 * @param db The database, to look up meeting time zones for date filters.
 * @param match The FTS5 query.
 * @param params The filters.
 * @returns Conditions to join with AND.
 */
async function conditions(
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
  }
  if (params.transcript === "yes") where.push(hasTranscript());
  if (params.transcript === "no") {
    where.push(sql<boolean>`NOT ${hasTranscript()}`);
  }
  if (params.from || params.to) {
    const zones = await db
      .selectFrom("meeting")
      .select("time_zone")
      .distinct()
      .execute();
    const ranges = zonedRanges(
      zones.map((z) => z.time_zone),
      params.from,
      params.to,
    );
    where.push(dateCondition(ranges));
  }
  return where;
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

/**
 * Shapes one result row.
 * @param row The selected row.
 * @returns The result.
 */
function toResult(row: {
  kind: SearchEntryKind;
  id: string;
  title: string;
  excerpt: string | null;
  agendaNumber: string | null;
  artifactType: ArtifactType | null;
  agendaItemId: string | null;
  meetingId: string;
  meetingTitle: string;
  startAt: string;
  timeZone: string;
  bodyName: string | null;
  transcript: TranscriptStatus;
}): SearchResult {
  const { excerpt } = row;
  return {
    kind: row.kind,
    id: row.id,
    title: toSegments(row.title),
    excerpt:
      (row.kind === "agenda_item" || row.artifactType === "transcript") &&
      excerpt?.includes(open)
        ? toSegments(excerpt)
        : null,
    agendaNumber: row.agendaNumber,
    artifactType: row.artifactType,
    agendaItemId: row.agendaItemId,
    meeting: {
      id: row.meetingId,
      title: row.meetingTitle,
      startAt: row.startAt,
      timeZone: row.timeZone,
      bodyName: row.bodyName,
      transcript: row.transcript,
    },
  };
}
