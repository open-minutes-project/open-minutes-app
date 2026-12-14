/**
 * D1 limits that SQLite itself doesn't enforce, so local tests would miss
 * them. See https://developers.cloudflare.com/d1/platform/limits/.
 */

/** Most bound parameters D1 accepts in one statement. */
export const D1_MAX_PARAMETERS = 100;

/**
 * Splits a list into runs no longer than `size`, so each fits in one
 * statement.
 * @param list The values to split.
 * @param size The longest run.
 * @returns The runs, in order; none for an empty list.
 */
export function chunk<T>(list: readonly T[], size: number): T[][] {
  if (size < 1) throw new RangeError(`chunk size must be at least 1: ${size}`);
  const runs: T[][] = [];
  for (let i = 0; i < list.length; i += size) {
    runs.push(list.slice(i, i + size));
  }
  return runs;
}

/**
 * Splits rows for a multi-row insert so each statement stays within D1's
 * parameter limit.
 * @param rows The rows to insert; each should have the same columns.
 * @returns The rows, in statement-sized runs.
 */
export function insertChunks<T extends object>(rows: readonly T[]): T[][] {
  const columns = Math.max(1, ...rows.map((r) => Object.keys(r).length));
  return chunk(rows, Math.floor(D1_MAX_PARAMETERS / columns));
}

/**
 * Runs a query once per statement-sized run of IDs and joins the results, for
 * `IN (...)` lists that can outgrow D1's parameter limit.
 * @param ids The IDs to look up.
 * @param query Runs the query for one run of IDs.
 * @param otherParameters Parameters the query binds besides the IDs.
 * @returns Every run's rows, in order of the runs.
 */
export async function selectInChunks<I, R>(
  ids: readonly I[],
  query: (run: I[]) => Promise<R[]>,
  otherParameters = 0,
): Promise<R[]> {
  const runs = chunk(ids, D1_MAX_PARAMETERS - otherParameters);
  return (await Promise.all(runs.map(async (run) => await query(run)))).flat();
}
