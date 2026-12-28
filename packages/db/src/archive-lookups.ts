/** Which links' Internet Archive copies to look up, and what was found. */
import { sql } from "kysely";

import type { Db } from "./index.ts";
import type { LinkStatus } from "./schema.ts";

/** A link whose Internet Archive lookup is due. */
export interface ArchiveLookup {
  url: string;
  status: LinkStatus;
  /** When a save was last asked for, if ever. */
  requestedAt: string | null;
}

/**
 * Links without an Internet Archive copy whose lookup is due: never looked
 * up, looked up before `lookedUpBefore`, or looked up before
 * `savedLookupBefore` when that lookup asked for a save (which takes a while
 * to show) or had one refused (which is asked for again).
 * @param db The database.
 * @param due When lookups are due.
 * @param due.lookedUpBefore UTC ISO 8601.
 * @param due.savedLookupBefore UTC ISO 8601, later than `lookedUpBefore`.
 * @param limit How many to return.
 * @returns The links: saves to look for first, then refused saves, so a
 *   backlog of never-looked-up links doesn't hold them up; then those, then
 *   the ones looked up longest ago.
 */
export async function dueArchiveLookups(
  db: Db,
  due: { lookedUpBefore: string; savedLookupBefore: string },
  limit: number,
): Promise<ArchiveLookup[]> {
  return await db
    .selectFrom("link_check")
    .select(["url", "status", "archive_requested_at as requestedAt"])
    .where("archive_url", "is", null)
    .where((eb) =>
      eb.or([
        eb("archive_checked_at", "is", null),
        eb("archive_checked_at", "<", due.lookedUpBefore),
        eb.and([
          eb.or([
            eb("archive_requested_at", ">=", eb.ref("archive_checked_at")),
            eb("archive_save_error", "is not", null),
          ]),
          eb("archive_checked_at", "<", due.savedLookupBefore),
        ]),
      ]),
    )
    .orderBy(
      sql`CASE
        WHEN archive_requested_at >= archive_checked_at THEN 0
        WHEN archive_save_error IS NOT NULL THEN 1
        ELSE 2
      END`,
    )
    .orderBy("archive_checked_at")
    .orderBy("created_at")
    .limit(limit)
    .execute();
}

/**
 * Records an Internet Archive lookup.
 * @param db The database.
 * @param url The link.
 * @param lookup What it found.
 * @param lookup.archiveUrl The snapshot found, or null.
 * @param lookup.requested Whether a save was asked for just now.
 * @param lookup.saveError Why a save request was refused, if one was.
 * @param now UTC ISO 8601.
 * @returns Nothing.
 */
export async function recordArchiveLookup(
  db: Db,
  url: string,
  lookup: {
    archiveUrl: string | null;
    requested: boolean;
    saveError?: string | null;
  },
  now: string,
): Promise<void> {
  await db
    .updateTable("link_check")
    .set({
      archive_url: lookup.archiveUrl,
      archive_checked_at: now,
      ...(lookup.requested ? { archive_requested_at: now } : {}),
      archive_save_error: lookup.saveError ?? null,
    })
    .where("url", "=", url)
    .execute();
}
