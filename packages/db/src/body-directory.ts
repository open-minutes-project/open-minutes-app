/** Bounded read helper for the public body directory. */
import { sql } from "kysely";

import { activeBodyCountInPlace, isSoleActiveBody } from "./body-sole.ts";
import { placeState } from "./directory.ts";
import type { Db } from "./index.ts";
import type { BodyClassification } from "./schema.ts";

/** Bodies per page in the public body directory. */
export const bodyDirectoryPageSize = 25;

/** Filters and pagination for the public body directory. */
export interface BodyDirectoryParams {
  /** Words that must each match the body, place or area name. */
  query?: string;
  /** Two-letter code of the state the body's place is in. */
  state?: string;
  /** Type of place, such as `city`. */
  kind?: string;
  /** Include bodies with a dissolution date. Defaults to false. */
  includeDissolved?: boolean;
  /** 1-based page number. Defaults to 1. */
  page?: number;
}

/** One row of the public body directory, with only what it displays. */
export interface BodyDirectoryRow {
  id: string;
  name: string;
  classification: BodyClassification;
  dissolutionDate: string | null;
  /** Whether this is the only current body in its place. */
  isSoleBody: boolean;
  jurisdiction: { id: string; name: string };
  parent: { id: string; name: string } | null;
}

/** One bounded page of bodies, with the matching total. */
export interface BodyDirectoryPage {
  total: number;
  page: number;
  pageSize: number;
  rows: BodyDirectoryRow[];
}

interface BodyDirectoryQueryRow {
  id: string;
  name: string;
  classification: BodyClassification;
  dissolutionDate: string | null;
  jurisdictionId: string;
  jurisdictionName: string;
  activeBodyCount: number;
  parentId: string | null;
  parentName: string | null;
}

/**
 * Builds the filtered directory query and normalizes its page number.
 * @param db The database.
 * @param params Search, place filters, dissolved choice and page.
 * @returns The matching query and normalized 1-based page.
 */
function bodyDirectoryMatches(db: Db, params: BodyDirectoryParams = {}) {
  const requestedPage = params.page ?? 1;
  const page = Number.isFinite(requestedPage)
    ? Math.max(1, Math.trunc(requestedPage))
    : 1;
  const words = (params.query ?? "")
    .trim()
    .toLowerCase()
    .split(/\s+/u)
    .filter(Boolean);

  let matching = db
    .selectFrom("body as b")
    .innerJoin("jurisdiction as j", "j.id", "b.jurisdiction_id")
    .innerJoin("division as area", "area.id", "j.division_id")
    .leftJoin("jurisdiction_directory as d", (join) =>
      join.onRef("d.jurisdiction_id", "=", "j.id").on("d.retired", "=", 0),
    )
    .leftJoin("body as p", "p.id", "b.parent_id");
  if (!params.includeDissolved) {
    matching = matching.where("b.dissolution_date", "is", null);
  }
  if (params.state) matching = matching.where(placeState, "=", params.state);
  if (params.kind) {
    matching = matching.where(sql`j.classification`, "=", params.kind);
  }
  for (const word of words) {
    matching = matching.where(
      sql<boolean>`instr(lower(b.name || ' ' || j.name || ' ' || area.name), ${word}) > 0`,
    );
  }
  return { matching, page };
}

/**
 * Shapes one joined directory row.
 * @param row The selected body, jurisdiction and parent fields.
 * @returns The displayed row.
 */
function toBodyDirectoryRow(row: BodyDirectoryQueryRow): BodyDirectoryRow {
  return {
    id: row.id,
    name: row.name,
    classification: row.classification,
    dissolutionDate: row.dissolutionDate,
    isSoleBody: isSoleActiveBody(row.dissolutionDate, row.activeBodyCount),
    jurisdiction: {
      id: row.jurisdictionId,
      name: row.jurisdictionName,
    },
    parent:
      row.parentId && row.parentName
        ? { id: row.parentId, name: row.parentName }
        : null,
  };
}

/**
 * One page of public bodies, ordered by their current name. Each search word
 * must match the body name, its place name or its area name. Active bodies
 * are shown by default; dissolved bodies can be included.
 * @param db The database.
 * @param params Search, dissolved choice and page.
 * @returns Matching rows for the page and the total number of matches.
 */
export async function listBodyDirectory(
  db: Db,
  params: BodyDirectoryParams = {},
): Promise<BodyDirectoryPage> {
  const { matching, page } = bodyDirectoryMatches(db, params);

  const [count, rows] = await Promise.all([
    matching
      .select((eb) => eb.fn.countAll<number>().as("total"))
      .executeTakeFirstOrThrow(),
    matching
      .select([
        "b.id",
        "b.name",
        "b.classification",
        "b.dissolution_date as dissolutionDate",
        "j.id as jurisdictionId",
        "j.name as jurisdictionName",
        activeBodyCountInPlace().as("activeBodyCount"),
        "p.id as parentId",
        "p.name as parentName",
      ])
      .orderBy("b.name")
      .orderBy("b.id")
      .limit(bodyDirectoryPageSize)
      .offset((page - 1) * bodyDirectoryPageSize)
      .execute(),
  ]);

  return {
    total: Number(count.total),
    page,
    pageSize: bodyDirectoryPageSize,
    rows: rows.map((row) => toBodyDirectoryRow(row)),
  };
}
