/** The national reference list and the local places whose records we show. */
import { sql } from "kysely";

import { directoryWords } from "./directory-text.ts";
import type { Db, JurisdictionClassification } from "./index.ts";

export interface PlaceFilter {
  q?: string;
  state?: string;
  kind?: string;
  page?: number;
  /** Leave out reference listings that have no local place. */
  localOnly?: boolean;
}

interface PlaceRow {
  censusId: string | null;
  jurisdictionId: string | null;
  name: string;
  kind: JurisdictionClassification;
  state: string;
  countyArea: string | null;
  activity: string | null;
  website: string | null;
  active: number;
  parent: string | null;
  /** Residents of a county, city or township. */
  population: number | null;
  /** Students in a school district. */
  enrollment: number | null;
  tracking: number;
}

/**
 * A place's state, for queries joining `jurisdiction AS j` with its listing,
 * `jurisdiction_directory AS d`. Local-only places use their division ID.
 */
export const placeState = sql<string>`coalesce(d.state,CASE WHEN j.division_id LIKE '%/district:dc%' THEN 'dc'
        ELSE substr(j.division_id,instr(j.division_id,'/state:')+7,2) END)`;

/**
 * Match the Census index or the current local name. The union keeps each
 * linked place just once, even if its Census name and local name differ.
 * @param filter Name, state and type.
 * @param words Normalized name words.
 * @returns A bounded-parameter CTE shared by page and count.
 */
function matches(filter: PlaceFilter, words: string[]) {
  const term = words.map((word) => `"${word}"*`).join(" ");
  const lookup = term
    ? sql`id IN (SELECT rowid FROM directory_search WHERE directory_search MATCH ${term})`
    : sql`1`;
  const local = sql.join(
    words.map((word) => sql`instr(lower(j.name), ${word}) > 0`),
    sql` AND `,
  );
  return sql`WITH places AS (
    SELECT census_id AS censusId, NULL AS jurisdictionId, name, kind, state,
      county_area AS countyArea, function_name AS activity, website,
      active, parent_name AS parent, population, enrollment, words
    FROM jurisdiction_directory WHERE jurisdiction_id IS NULL AND retired = 0 AND ${filter.localOnly ? sql`0` : lookup}
    UNION ALL
    SELECT d.census_id, j.id, j.name, j.classification,
      ${placeState},
      d.county_area, d.function_name, d.website, coalesce(d.active,1), d.parent_name, d.population, d.enrollment, coalesce(d.words,lower(j.name))
    FROM jurisdiction AS j LEFT JOIN jurisdiction_directory AS d ON d.jurisdiction_id = j.id AND d.retired = 0
    ${term ? sql`WHERE (${local}) OR d.${lookup}` : sql``}
  ), filtered AS (
    SELECT * FROM places WHERE 1
    ${filter.state ? sql`AND state = ${filter.state}` : sql``}
    ${filter.kind ? sql`AND kind = ${filter.kind}` : sql``}
  )`;
}

/**
 * A single test shared by finder, request form and atomic submission.
 * @param column The outer query's jurisdiction ID column.
 * @returns A SQLite boolean.
 */
export function trackingFor(
  column: "jurisdictionId" | "jurisdiction_id" | "j.id",
) {
  const id = sql.ref(
    {
      jurisdictionId: "filtered.jurisdictionId",
      jurisdiction_id: "jurisdiction_directory.jurisdiction_id",
      "j.id": "j.id",
    }[column],
  );
  return sql<number>`CASE WHEN ${id} IS NULL THEN 0 ELSE EXISTS (
    SELECT 1 FROM body b WHERE b.jurisdiction_id=${id} AND (
      EXISTS (SELECT 1 FROM source_body sb JOIN source s ON s.id=sb.source_id
        WHERE sb.body_id=b.id AND s.enabled=1)
      OR EXISTS (SELECT 1 FROM source s, json_each(s.title_rules) r
        WHERE s.enabled=1 AND json_extract(r.value,'$.bodyId')=b.id)
    )
  ) END`;
}

/**
 * Search across the country. A link to a place is not evidence of a running
 * import. Check for an enabled source mapped to at least one of its bodies.
 * Larger places come first, school districts by their students. Places with no
 * listed size follow, by name.
 * @param db Database.
 * @param filter Search fields and one-based page.
 * @returns A page of public information, never requests or viewer state.
 */
export async function findPlaces(db: Db, filter: PlaceFilter) {
  const words = directoryWords((filter.q ?? "").slice(0, 200))
    .split(" ")
    .filter(Boolean)
    .slice(0, 16);
  const name = words.join(" ");
  const base = matches(filter, words);
  const page = Math.min(10000, Math.max(1, Math.trunc(filter.page ?? 1) || 1));
  const pageSize = 25;
  const order = name
    ? sql`CASE WHEN words=${name} THEN 0 WHEN words LIKE ${name + "%"} THEN 1 ELSE 2 END,`
    : sql``;
  const [count, result] = await Promise.all([
    sql<{
      total: number;
    }>`${base} SELECT count(*) AS total FROM filtered`.execute(db),
    sql<PlaceRow>`${base}
      SELECT censusId, jurisdictionId, name, kind, state, countyArea, activity, website, active, parent, population, enrollment,
        ${trackingFor("jurisdictionId")} AS tracking
      FROM filtered
      ORDER BY ${order} active DESC, coalesce(population, enrollment) DESC, name COLLATE NOCASE, state, jurisdictionId, censusId
      LIMIT ${pageSize} OFFSET ${(page - 1) * pageSize}`.execute(db),
  ]);
  return { page, pageSize, total: count.rows[0]!.total, rows: result.rows };
}

/**
 * Read a current listing for the request and setup forms.
 * @param db Database.
 * @param census Census unit ID.
 * @returns The listing, if present.
 */
export function directoryEntry(db: Db, census: string) {
  return db
    .selectFrom("jurisdiction_directory")
    .select([
      "census_id as censusId",
      "name",
      "kind",
      "state",
      "county_area as area",
      "website",
      "verified_division_id as divisionId",
      "active",
      "jurisdiction_id as jurisdictionId",
      trackingFor("jurisdiction_id").as("tracking"),
    ])
    .where("census_id", "=", census)
    .where("retired", "=", 0)
    .executeTakeFirst();
}

/**
 * A person's outstanding request. Other readers' requests are private.
 * @param db Database.
 * @param userId Signed-in reader.
 * @param census Census unit ID.
 * @returns A pending request ID if one exists.
 */
export function pendingTracking(db: Db, userId: string, census: string) {
  return db
    .selectFrom("proposal")
    .select("id")
    .where("kind", "=", "place")
    .where("target_id", "=", `census_${census}`)
    .where("status", "=", "pending")
    .where("proposed_by", "=", userId)
    .executeTakeFirst();
}
