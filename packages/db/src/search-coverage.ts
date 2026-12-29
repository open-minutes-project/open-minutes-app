import { sql, type RawBuilder } from "kysely";

import type { Db } from "./index.ts";

/** Counts of meetings with each kind of searchable evidence. */
export interface SearchCoverage {
  bodyId: string;
  meetings: number;
  agendaItems: number;
  minutesTitles: number;
  transcripts: number;
}

/**
 * Count known meetings once each, even with several recordings. Like body
 * coverage, include shared artifacts and this body's own. Unlike the detailed
 * view, use the whole date range and count only what search indexes. A link
 * to a transcript without parsed lines adds no searchable speech.
 * @param db The database.
 * @param bodyId The selected body.
 * @param dates Limits on the meetings' local dates.
 * @returns Coverage before keyword and record filters, or null for an unknown body.
 */
export async function searchCoverage(
  db: Db,
  bodyId: string,
  dates?: RawBuilder<boolean>,
): Promise<SearchCoverage | null> {
  const { rows } = await sql<SearchCoverage>`
    SELECT b.id AS bodyId, count(m.id) AS meetings,
      count(m.id) FILTER (WHERE EXISTS (
        SELECT 1 FROM agenda_item AS ai WHERE ai.meeting_id = m.id
      )) AS agendaItems,
      count(m.id) FILTER (WHERE EXISTS (
        SELECT 1 FROM artifact AS a
        WHERE a.meeting_id = m.id AND a.type = 'minutes'
          AND (a.body_id IS NULL OR a.body_id = b.id) AND a.title IS NOT NULL
      )) AS minutesTitles,
      count(m.id) FILTER (WHERE EXISTS (
        SELECT 1 FROM artifact AS a
        INNER JOIN transcript AS t ON t.artifact_id = a.id
        WHERE a.meeting_id = m.id AND a.type = 'transcript'
          AND (a.body_id IS NULL OR a.body_id = b.id) AND a.title IS NOT NULL
          AND octet_length(t.segments) > 2
      )) AS transcripts
    FROM body AS b
    LEFT JOIN meeting_body AS mb ON mb.body_id = b.id
    LEFT JOIN meeting AS m ON m.id = mb.meeting_id AND ${dates ?? sql`1`}
    WHERE b.id = ${bodyId}
    GROUP BY b.id
  `.execute(db);
  return rows[0] ?? null;
}
