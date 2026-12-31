/** Counting what a search finds, for saved searches. */
import { sql } from "kysely";

import type { Db } from "./index.ts";
import {
  conditions,
  localDates,
  matchingRecords,
  type SearchParams,
} from "./search-conditions.ts";
import { toMatchQuery } from "./search-text.ts";

/**
 * Counts a search's matches without ranking or loading them.
 * @param db The database.
 * @param params The query and filters.
 * @param limit Where to stop counting.
 * @returns How many match, `limit` at most.
 */
export async function countMatches(
  db: Db,
  params: SearchParams,
  limit: number,
): Promise<number> {
  const match = toMatchQuery(params.query);
  if (!match) return 0;
  const dates =
    params.from || params.to
      ? await localDates(db, params.from, params.to)
      : undefined;
  const { rows } = await sql<{ n: number }>`
    SELECT count(*) AS n FROM (
      SELECT 1 ${matchingRecords(conditions(dates, match, params))}
      LIMIT ${limit}
    )
  `.execute(db);
  return rows[0]?.n ?? 0;
}
