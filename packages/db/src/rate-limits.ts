/** Fixed-window rate limits kept in D1, for limits Better Auth doesn't cover. */
import { sql } from "kysely";

import type { Db } from "./index.ts";

/**
 * Takes one use of a fixed-window rate limit.
 * @param db The database.
 * @param key What's limited, such as `sign-in:<hash>`.
 * @param limit The window and how many uses it allows.
 * @param limit.windowMs The window, in milliseconds.
 * @param limit.max Uses allowed per window.
 * @param limit.now The time.
 * @returns `true` when this use is within the limit.
 */
export async function takeRateLimit(
  db: Db,
  key: string,
  limit: { windowMs: number; max: number; now: Date },
): Promise<boolean> {
  const now = limit.now.toISOString();
  const cutoff = new Date(limit.now.getTime() - limit.windowMs).toISOString();
  const row = await db
    .insertInto("rate_counter")
    .values({ key, window_start: now, count: 1 })
    .onConflict((oc) =>
      oc.column("key").doUpdateSet({
        count: sql<number>`CASE WHEN rate_counter.window_start < ${cutoff} THEN 1 ELSE rate_counter.count + 1 END`,
        window_start: sql<string>`CASE WHEN rate_counter.window_start < ${cutoff} THEN ${now} ELSE rate_counter.window_start END`,
      }),
    )
    .returning("count")
    .executeTakeFirstOrThrow();
  return row.count <= limit.max;
}
