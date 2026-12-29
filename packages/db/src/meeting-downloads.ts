import { sql } from "kysely";

import type { Db } from "./index.ts";

// Full meeting details and transcript labels use several queries per meeting.
// Keep each request small even when the archive spans thousands of meetings.
export const meetingsPerDownload = 8;

interface Part {
  year: string;
  first: string;
  last: string;
  count: number;
}

/**
 * Divide the archive by UTC start year and then by stable ID. Return only
 * boundaries so the index never has to load the meeting or transcript text.
 * @param db The archive.
 * @returns One row per downloadable file.
 */
export async function meetingDownloads(db: Db) {
  const { rows } = await sql<Part>`
    WITH numbered AS (
      SELECT id, substr(start_at,1,4) AS year,
        (row_number() OVER (PARTITION BY substr(start_at,1,4) ORDER BY id) - 1)
          / CAST(${meetingsPerDownload} AS INTEGER) AS part
      FROM meeting
    )
    SELECT year, min(id) AS first, max(id) AS last, count(*) AS count
    FROM numbered GROUP BY year, part ORDER BY year DESC, part
  `.execute(db);
  return rows;
}

/**
 * Resolve the inclusive bounds from one index entry. Never silently truncate
 * a file if the archive changed between reading the index and downloading it.
 * @param db The archive.
 * @param part Expected range and size.
 * @returns Ordered meeting IDs or null if the boundaries or count changed.
 */
export async function downloadMeetingIds(db: Db, part: Part) {
  const rows = await db
    .selectFrom("meeting")
    .select("id")
    .where("start_at", ">=", part.year + "-01-01")
    .where("start_at", "<=", part.year + "-12-31T23:59:59Z")
    .where("id", ">=", part.first)
    .where("id", "<=", part.last)
    .orderBy("id")
    .limit(meetingsPerDownload + 1)
    .execute();
  return rows.length === part.count &&
    rows.length <= meetingsPerDownload &&
    rows[0]?.id === part.first &&
    rows.at(-1)?.id === part.last
    ? rows.map((row) => row.id)
    : null;
}
