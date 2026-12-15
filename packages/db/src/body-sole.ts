import { sql } from "kysely";

/**
 * Counts current bodies in the same place as the outer query's body. The
 * calling query must alias the outer body table as `b`.
 * @returns A correlated SQL count for the `activeBodyCount` column.
 */
export function activeBodyCountInPlace() {
  return sql<number>`(
    SELECT COUNT(*)
    FROM body AS active_body
    WHERE active_body.jurisdiction_id = b.jurisdiction_id
      AND active_body.dissolution_date IS NULL
  )`;
}

/**
 * Whether a body is the only current body in its place.
 * @param dissolutionDate When the body dissolved, if it has.
 * @param activeBodyCount Current bodies in the same place.
 * @returns True only for a current body whose place has no other current body.
 */
export function isSoleActiveBody(
  dissolutionDate: string | null,
  activeBodyCount: number | string,
): boolean {
  return dissolutionDate === null && Number(activeBodyCount) === 1;
}
