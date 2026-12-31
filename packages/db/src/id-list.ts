/** Matching many IDs in one query. */
import { sql, type RawBuilder } from "kysely";

/**
 * IDs to match, bound once, since D1 allows only 100 parameters per query.
 * @param ids The IDs.
 * @returns A subquery to use with `in`.
 */
export const idList = (ids: string[]): RawBuilder<string> =>
  sql<string>`(SELECT value FROM json_each(${JSON.stringify(ids)}))`;
