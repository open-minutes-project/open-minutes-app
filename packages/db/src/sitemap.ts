/**
 * The public records listed in the site's sitemaps, for search engines. Every
 * place, body and person fits one sitemap; meetings come in pages of
 * {@link sitemapPageSize}, well under the 50,000 URLs a sitemap may hold.
 */
import type { Db } from "./index.ts";

/** Meetings per sitemap page. */
export const sitemapPageSize = 10_000;

/** A record with a page, and when it last changed. */
export interface SitemapRecord {
  id: string;
  name: string;
  /** UTC ISO 8601. */
  updatedAt: string;
}

/** A meeting with a page; its path needs the title, start and time zone. */
export interface SitemapMeeting {
  id: string;
  title: string;
  startAt: string;
  timeZone: string;
  updatedAt: string;
}

/**
 * Every place, body and person, for the sitemap of the site's directory.
 * @param db The database.
 * @returns Each kind, ordered by ID.
 */
export async function listSitemapDirectory(db: Db): Promise<{
  jurisdictions: SitemapRecord[];
  bodies: SitemapRecord[];
  people: SitemapRecord[];
}> {
  const [jurisdictions, bodies, people] = await Promise.all(
    (["jurisdiction", "body", "person"] as const).map((table) =>
      db
        .selectFrom(table)
        .select(["id", "name", "updated_at as updatedAt"])
        .orderBy("id")
        .execute(),
    ),
  );
  return {
    jurisdictions: jurisdictions ?? [],
    bodies: bodies ?? [],
    people: people ?? [],
  };
}

/**
 * How many pages of meetings the sitemap index lists.
 * @param db The database.
 * @returns At least 1, so the index never points nowhere.
 */
export async function countSitemapMeetingPages(db: Db): Promise<number> {
  const row = await db
    .selectFrom("meeting")
    .select((eb) => eb.fn.countAll<number>().as("count"))
    .executeTakeFirstOrThrow();
  return Math.max(1, Math.ceil(Number(row.count) / sitemapPageSize));
}

/**
 * One page of meetings for the sitemap, in ID order (TypeIDs sort by when
 * they were made, so pages stay stable as meetings are added).
 * @param db The database.
 * @param page From 1.
 * @returns Up to {@link sitemapPageSize} meetings.
 */
export async function listSitemapMeetings(
  db: Db,
  page: number,
): Promise<SitemapMeeting[]> {
  return await db
    .selectFrom("meeting")
    .select([
      "id",
      "title",
      "start_at as startAt",
      "time_zone as timeZone",
      "updated_at as updatedAt",
    ])
    .orderBy("id")
    .limit(sitemapPageSize)
    .offset((page - 1) * sitemapPageSize)
    .execute();
}
