/**
 * Full-text search over meetings, agenda items, document titles and
 * transcripts, grouped by meeting. The index is kept up to date by triggers
 * in `migrations/0006_search.sql`.
 */
import { sql, type RawBuilder } from "kysely";

import type { Db } from "./index.ts";
import { sameTitleMeetings } from "./meeting-label.ts";
import { provenanceColumns } from "./record-provenance.ts";
import {
  conditions,
  localDates,
  repeatsItem,
  type SearchParams,
} from "./search-conditions.ts";
import { searchCoverage, type SearchCoverage } from "./search-coverage.ts";
import {
  convening,
  toMeeting,
  toResult,
  type SearchGroup,
} from "./search-result.ts";
import { close, open, toMatchQuery } from "./search-text.ts";
import { transcriptStatus } from "./transcript-status.ts";

/** How many matches a meeting shows before linking to the rest. */
const MATCHES_PER_MEETING = 3;

export interface SearchResults {
  /** Known records for the selected body and dates before filtering by words. */
  coverage: SearchCoverage | null;
  /** Matches across all pages. */
  total: number;
  /** Meetings with a match, across all pages. */
  meetings: number;
  page: number;
  /** How many pages there are, at least 1. */
  pages: number;
  /** Each meeting with its best matches, in order. */
  groups: SearchGroup[];
}

/**
 * Searches meeting titles, agenda items, document titles and transcripts.
 * Pages hold whole meetings, each with its best matches. A search within one
 * meeting pages through all of that meeting's matches instead.
 * @param db The database.
 * @param params The query, filters and page.
 * @returns One page of meetings, best first, with the totals.
 */
export async function search(
  db: Db,
  params: SearchParams,
): Promise<SearchResults> {
  const page = Math.max(1, Math.floor(params.page ?? 1));
  const none: SearchResults = {
    coverage: null,
    total: 0,
    meetings: 0,
    page,
    pages: 1,
    groups: [],
  };
  const match = toMatchQuery(params.query);
  if (!match) return none;

  const size = params.pageSize ?? (params.meetingId ? 20 : 10);
  const dates =
    params.from || params.to
      ? await localDates(db, params.from, params.to)
      : undefined;
  const [coverage, ranked] = await Promise.all([
    params.bodyId ? searchCoverage(db, params.bodyId, dates) : null,
    rankMatches(db, {
      where: conditions(dates, match, params),
      sort: params.sort,
      // One meeting's matches fill the page; otherwise meetings do.
      meetings: params.meetingId
        ? { skip: 0, take: 1 }
        : { skip: (page - 1) * size, take: size },
      matches: params.meetingId
        ? { skip: (page - 1) * size, take: size }
        : { skip: 0, take: MATCHES_PER_MEETING },
    }),
  ]);
  const [first] = ranked;
  if (!first) return { ...none, coverage };
  const units = params.meetingId ? first.rows : first.meetings;
  return {
    coverage,
    total: first.total,
    meetings: first.meetings,
    page,
    pages: Math.max(1, Math.ceil(units / size)),
    groups: await loadGroups(db, match, ranked, params.now),
  };
}

interface Span {
  skip: number;
  take: number;
}

interface RankedMatch {
  /** Matches in the whole search. */
  total: number;
  /** Matches in the whole search, besides those in a meeting's own title. */
  rows: number;
  meetings: number;
  /** The match's `search_entry.id`; null on a page past the end. */
  entryId: number | null;
  /** Matches in this meeting. */
  matches: number;
}

/**
 * Every match with its score. FTS5 refuses bm25() in a grouped query, so
 * scores are worked out here first. Matches in a title count ten times those
 * in a description.
 * @param where Conditions to join with AND.
 * @returns A SELECT to use as a materialized table.
 */
function scoredMatches(where: RawBuilder<boolean>[]) {
  return sql`
    SELECT e.id, e.meeting_id, m.start_at, e.kind = 'meeting' AS in_heading,
      bm25(search_index, 10.0, 1.0) AS score
    FROM search_index
    INNER JOIN search_entry AS e ON e.id = search_index.rowid
    INNER JOIN meeting AS m ON m.id = e.meeting_id
    LEFT JOIN artifact AS a ON a.id = e.record_id AND e.kind = 'artifact'
    WHERE ${sql.join(where, sql` AND `)}
  `;
}

/**
 * Picks the matches to show: which meetings, and which matches in each. A
 * match in a meeting's own title shows in its heading, so it always comes
 * with its meeting and takes no other match's place.
 * @param db The database.
 * @param options The conditions, the order and how much to take.
 * @param options.where Conditions to join with AND.
 * @param options.sort Best match first, or the latest meetings.
 * @param options.meetings Which meetings to take.
 * @param options.matches Which matches to take in each.
 * @returns A row for each match, in order, all with the same totals.
 */
async function rankMatches(
  db: Db,
  options: {
    where: RawBuilder<boolean>[];
    sort: SearchParams["sort"];
    meetings: Span;
    matches: Span;
  },
): Promise<RankedMatch[]> {
  const { meetings, matches } = options;
  const order =
    options.sort === "newest"
      ? sql`start_at DESC, best, meeting_id`
      : sql`best, start_at DESC, meeting_id`;
  const { rows } = await sql<RankedMatch>`
    WITH scored AS MATERIALIZED (${scoredMatches(options.where)}),
    grouped AS (
      SELECT meeting_id, start_at, min(score) AS best, count(*) AS matches
      FROM scored GROUP BY meeting_id
    ),
    shown AS (
      SELECT *, row_number() OVER (ORDER BY ${order}) AS place FROM grouped
      ORDER BY place LIMIT ${meetings.take} OFFSET ${meetings.skip}
    ),
    numbered AS (
      SELECT scored.id, scored.in_heading, shown.place, shown.matches,
        row_number() OVER (
          PARTITION BY scored.meeting_id, scored.in_heading
          ORDER BY scored.score, scored.id
        ) AS n
      FROM shown INNER JOIN scored ON scored.meeting_id = shown.meeting_id
    )
    SELECT totals.total, totals.rows, totals.meetings,
      picked.id AS entryId, picked.matches
    FROM (
      SELECT count(*) AS total, coalesce(sum(NOT in_heading), 0) AS rows,
        count(DISTINCT meeting_id) AS meetings
      FROM scored
    ) AS totals
    LEFT JOIN (
      SELECT * FROM numbered
      WHERE in_heading
        OR (n > ${matches.skip} AND n <= ${matches.skip + matches.take})
    ) AS picked ON 1
    ORDER BY picked.place, picked.in_heading DESC, picked.n
  `.execute(db);
  return rows;
}

/**
 * Loads what to show for the picked matches.
 * @param db The database.
 * @param match The FTS5 query, to highlight what matched.
 * @param ranked The matches, in order.
 * @param now The current time, for transcript status.
 * @returns The meetings, each with its matches.
 */
async function loadGroups(
  db: Db,
  match: string,
  ranked: RankedMatch[],
  now?: string,
): Promise<SearchGroup[]> {
  const ids = ranked.flatMap((r) => r.entryId ?? []);
  if (ids.length === 0) return [];
  const rows = await selectMatches(db, match, ids, now);
  const byId = new Map(rows.map((row) => [row.entryId, row]));
  const groups = new Map<string, SearchGroup>();
  for (const { entryId, matches } of ranked) {
    const row = entryId === null ? undefined : byId.get(entryId);
    if (!row) continue;
    let group = groups.get(row.meetingId);
    if (!group) {
      group = { meeting: toMeeting(row), matches, results: [] };
      groups.set(row.meetingId, group);
    }
    if (row.kind !== "meeting") group.results.push(toResult(row, row.kind));
  }
  return [...groups.values()];
}

// Cite the version actually indexed, even if a replacement awaits parsing.
const citedVersion = sql<boolean>`v.id = coalesce(t.artifact_version_id, (
  SELECT id FROM artifact_version WHERE artifact_id = a.id
  ORDER BY retrieved_at DESC, created_at DESC, id DESC LIMIT 1
))`;

/**
 * Selects some matches with their meetings.
 * @param db The database.
 * @param match The FTS5 query, to highlight what matched.
 * @param ids Their `search_entry` IDs.
 * @param now The current time, for transcript status.
 * @returns A row for each, in no particular order.
 */
function selectMatches(db: Db, match: string, ids: number[], now?: string) {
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
    .leftJoin("transcript as t", "t.artifact_id", "a.id")
    .leftJoin("artifact_version as v", (join) => join.on(citedVersion))
    .leftJoin("link_check as c", "c.url", "v.source_url")
    .where(sql<boolean>`search_index MATCH ${match}`)
    .where("e.id", "in", ids)
    .select([
      "e.id as entryId",
      "e.kind",
      "e.record_id as id",
      "m.id as meetingId",
      "m.title as meetingTitle",
      "m.status",
      "m.start_at as startAt",
      "m.start_time_unknown as startTimeUnknown",
      "m.time_zone as timeZone",
      sql<string>`highlight(search_index, 0, ${open}, ${close})`.as("title"),
      sql<
        string | null
      >`snippet(search_index, 1, ${open}, ${close}, '…', 32)`.as("excerpt"),
      "ai.number as agendaNumber",
      "a.type as artifactType",
      "t.segments",
      ...provenanceColumns,
      sql<string | null>`json_extract(a.extras, '$.youtubeId')`.as("youtubeId"),
      "a.agenda_item_id as agendaItemId",
      sql<number>`(
        SELECT count(*) FROM artifact AS same
        WHERE same.agenda_item_id = ai.id AND ${repeatsItem("same", "ai")}
      )`.as("attachments"),
      "m.location",
      sameTitleMeetings().as("sameTitle"),
      convening("b.name").as("bodyName"),
      convening("j.name").as("placeName"),
      transcriptStatus(now).as("transcript"),
    ])
    .execute();
}
