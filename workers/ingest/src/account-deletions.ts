import { buildAccountDeletion, createDb, findRestoredAccounts } from "@pma/db";

/**
 * Deletes accounts again that a restored database brought back (ADR 0027).
 * Does nothing otherwise.
 * @param d1 The database.
 * @param now The time.
 * @returns How many were deleted.
 */
export async function deleteRestoredAccounts(
  d1: D1Database,
  now: Date,
): Promise<number> {
  const db = createDb(d1);
  const restored = await findRestoredAccounts(db, now.toISOString());
  for (const account of restored) {
    // oxlint-disable-next-line no-await-in-loop -- each is its own batch
    await d1.batch(
      buildAccountDeletion(db, account).map((s) =>
        d1.prepare(s.sql).bind(...s.parameters),
      ),
    );
  }
  return restored.length;
}
