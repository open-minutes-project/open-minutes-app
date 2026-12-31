/**
 * The public bodies an account keeps as favorites. Only the account's owner
 * may see them: never count them in public, or show them to admins, in the
 * API or in downloads. Changing one writes no audit event.
 */
import { sql } from "kysely";

import type { Db } from "./index.ts";
import { meetingsWhere, type NearbyMeeting } from "./nearby.ts";

/** Most favorites an account can have. */
export const maxFavorites = 200;

/**
 * Adds a body to an account's favorites. Adding it again changes nothing.
 * @param db The database.
 * @param userId The account.
 * @param bodyId An existing body.
 * @returns `false` when the account has no room for it.
 */
export async function addFavorite(
  db: Db,
  userId: string,
  bodyId: string,
): Promise<boolean> {
  // Counted in the same statement, so two requests can't pass the limit.
  await sql`
    INSERT INTO favorite_body (user_id, body_id)
    SELECT ${userId}, ${bodyId}
    WHERE (SELECT count(*) FROM favorite_body WHERE user_id = ${userId}) < ${maxFavorites}
    ON CONFLICT DO NOTHING`.execute(db);
  const row = await db
    .selectFrom("favorite_body")
    .select("body_id")
    .where("user_id", "=", userId)
    .where("body_id", "=", bodyId)
    .executeTakeFirst();
  return row !== undefined;
}

/**
 * Takes a body out of an account's favorites.
 * @param db The database.
 * @param userId The account.
 * @param bodyId The body.
 * @returns Nothing.
 */
export async function removeFavorite(
  db: Db,
  userId: string,
  bodyId: string,
): Promise<void> {
  await db
    .deleteFrom("favorite_body")
    .where("user_id", "=", userId)
    .where("body_id", "=", bodyId)
    .execute();
}

/**
 * Which bodies are an account's favorites.
 * @param db The database.
 * @param userId The account.
 * @returns Their IDs.
 */
export async function favoriteBodyIds(
  db: Db,
  userId: string,
): Promise<string[]> {
  const rows = await db
    .selectFrom("favorite_body")
    .select("body_id")
    .where("user_id", "=", userId)
    .execute();
  return rows.map((row) => row.body_id);
}

/**
 * The next meetings of an account's favorites, without cancelled ones. A
 * joint meeting of two favorites is listed once.
 * @param db The database.
 * @param userId The account.
 * @param limit Most to list.
 * @param now The current time, UTC ISO 8601.
 * @returns Soonest first.
 */
export async function favoriteMeetings(
  db: Db,
  userId: string,
  limit: number,
  now = new Date().toISOString(),
): Promise<NearbyMeeting[]> {
  return await meetingsWhere(
    db,
    sql`b.id IN (SELECT body_id FROM favorite_body WHERE user_id = ${userId})`,
    { upcoming: true, limit },
    now,
  );
}
