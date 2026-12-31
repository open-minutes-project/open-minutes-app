/**
 * What counts as news, wherever the site says what's new. Imports of older
 * meetings stamp their rows like any other, so being found lately isn't
 * enough on its own.
 */
import { sql, type RawBuilder } from "kysely";

import type { ArtifactType } from "./schema.ts";

/** A record found longer than this after its meeting isn't news. */
export const NEWS_MAX_AGE_DAYS = 120;

/** Records that are news; attachments are too many. */
export const NEWS_RECORD_TYPES = [
  "agenda",
  "packet",
  "minutes",
  "video",
  "audio",
  "transcript",
] as const satisfies readonly ArtifactType[];

/**
 * Whether something was news when it was found: its meeting was still ahead,
 * or took place in the 120 days before.
 * @param foundAt The column saying when the site first found it, such as
 *   `a.created_at`.
 * @param startAt The column with its meeting's start, such as `m.start_at`.
 * @returns A condition.
 */
export function wasNews(foundAt: string, startAt: string): RawBuilder<boolean> {
  return sql<boolean>`${sql.ref(startAt)} >= strftime(
    '%Y-%m-%dT%H:%M:%fZ', ${sql.ref(foundAt)}, ${`-${NEWS_MAX_AGE_DAYS} days`}
  )`;
}
