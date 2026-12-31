/**
 * Searches an account keeps, to run again and see what's new. Only the
 * account's owner may see them: never show or count them on admin pages, in
 * MCP tools, the public API or downloads. Changing one writes no audit event.
 */
import { sql } from "kysely";

import type { Db } from "./index.ts";
import type { ArtifactType } from "./schema.ts";
import type { SearchParams } from "./search-conditions.ts";

/** Most searches an account can save. */
export const maxSavedSearches = 20;

/** How far back "new" goes for a saved search. */
const NEW_FOR_MS = 7 * 24 * 60 * 60 * 1000;

/** The parts of a search that are saved: not its dates, meeting or order. */
export type SavedSearchSettings = Pick<
  SearchParams,
  "query" | "jurisdictionId" | "bodyId" | "artifactType" | "transcript"
>;

/** A place or body a search is limited to; no name when it no longer exists. */
interface SavedPlace {
  id: string;
  name: string | null;
}

export interface SavedSearch {
  id: string;
  query: string;
  jurisdiction: SavedPlace | null;
  body: (SavedPlace & { placeName: string | null }) | null;
  artifactType: ArtifactType | null;
  transcript: "yes" | "no" | null;
}

/**
 * The time that anything new was found after.
 * @param now The current time.
 * @returns Seven days earlier, UTC ISO 8601.
 */
export function newSince(now = new Date()): string {
  return new Date(now.getTime() - NEW_FOR_MS).toISOString();
}

/**
 * Tidies typed words without changing what they find.
 * @param query The words.
 * @returns Them with single spaces, and accents written one way.
 */
function tidy(query: string): string {
  return query.normalize("NFC").replaceAll(/\s+/gu, " ").trim();
}

/**
 * What makes two searches the same one.
 * @param search The search.
 * @returns A key that ignores letter case and extra spaces.
 */
function searchKey(search: SavedSearchSettings): string {
  return JSON.stringify([
    tidy(search.query).toLowerCase(),
    search.jurisdictionId ?? null,
    search.bodyId ?? null,
    search.artifactType ?? null,
    search.transcript ?? null,
  ]);
}

/**
 * Finds an account's saved copy of a search.
 * @param db The database.
 * @param userId The account.
 * @param search The search.
 * @returns Its ID, or null when it isn't saved.
 */
export async function findSavedSearch(
  db: Db,
  userId: string,
  search: SavedSearchSettings,
): Promise<string | null> {
  const row = await db
    .selectFrom("saved_search")
    .select("id")
    .where("user_id", "=", userId)
    .where("search_key", "=", searchKey(search))
    .executeTakeFirst();
  return row?.id ?? null;
}

/**
 * Saves a search. Saving the same one again changes nothing.
 * @param db The database.
 * @param userId The account.
 * @param search The search.
 * @returns `false` when the account has no room for it.
 */
export async function saveSearch(
  db: Db,
  userId: string,
  search: SavedSearchSettings,
): Promise<boolean> {
  // Counted in the same statement, so two requests can't pass the limit.
  await sql`
    INSERT INTO saved_search (
      id, user_id, query, jurisdiction_id, body_id, artifact_type, transcript,
      search_key
    )
    SELECT ${crypto.randomUUID()}, ${userId}, ${tidy(search.query)},
      ${search.jurisdictionId ?? null}, ${search.bodyId ?? null},
      ${search.artifactType ?? null}, ${search.transcript ?? null},
      ${searchKey(search)}
    WHERE (SELECT count(*) FROM saved_search WHERE user_id = ${userId}) < ${maxSavedSearches}
    ON CONFLICT DO NOTHING`.execute(db);
  return (await findSavedSearch(db, userId, search)) !== null;
}

/**
 * Removes a saved search.
 * @param db The database.
 * @param userId The account it must belong to.
 * @param id The saved search.
 * @returns Nothing.
 */
export async function removeSavedSearch(
  db: Db,
  userId: string,
  id: string,
): Promise<void> {
  await db
    .deleteFrom("saved_search")
    .where("user_id", "=", userId)
    .where("id", "=", id)
    .execute();
}

/**
 * An account's saved searches.
 * @param db The database.
 * @param userId The account.
 * @returns Them in order of their words, with the names of their filters.
 */
export async function listSavedSearches(
  db: Db,
  userId: string,
): Promise<SavedSearch[]> {
  const rows = await db
    .selectFrom("saved_search as s")
    .leftJoin("jurisdiction as j", "j.id", "s.jurisdiction_id")
    .leftJoin("body as b", "b.id", "s.body_id")
    .leftJoin("jurisdiction as bj", "bj.id", "b.jurisdiction_id")
    .select([
      "s.id",
      "s.query",
      "s.jurisdiction_id",
      "s.body_id",
      "s.artifact_type",
      "s.transcript",
      "j.name as jurisdiction_name",
      "b.name as body_name",
      "bj.name as place_name",
    ])
    .where("s.user_id", "=", userId)
    .orderBy("s.search_key")
    .execute();
  return rows.map((row) => ({
    id: row.id,
    query: row.query,
    jurisdiction:
      row.jurisdiction_id === null
        ? null
        : { id: row.jurisdiction_id, name: row.jurisdiction_name },
    body:
      row.body_id === null
        ? null
        : {
            id: row.body_id,
            name: row.body_name,
            placeName: row.place_name,
          },
    artifactType: row.artifact_type,
    transcript: row.transcript,
  }));
}

/**
 * One of an account's saved searches, ready to run.
 * @param db The database.
 * @param userId The account it must belong to.
 * @param id The saved search.
 * @returns What to search for, or null when the account has no such search.
 */
export async function getSavedSearch(
  db: Db,
  userId: string,
  id: string,
): Promise<SavedSearchSettings | null> {
  const row = await db
    .selectFrom("saved_search")
    .selectAll()
    .where("user_id", "=", userId)
    .where("id", "=", id)
    .executeTakeFirst();
  if (!row) return null;
  return {
    query: row.query,
    ...(row.jurisdiction_id && { jurisdictionId: row.jurisdiction_id }),
    ...(row.body_id && { bodyId: row.body_id }),
    ...(row.artifact_type && { artifactType: row.artifact_type }),
    ...(row.transcript && { transcript: row.transcript }),
  };
}
