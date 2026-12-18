/**
 * What a source's admin page shows beyond its settings (issue #144): how
 * many meetings it imported each year, and the recording channels of the
 * bodies it maps.
 */
import { sql } from "kysely";

import type { Db } from "./index.ts";
import type { RecordingChannelRow } from "./recording-channels.ts";

/** Meetings a source imported in one year. */
export interface SourceYear {
  year: number;
  meetings: number;
}

/**
 * Counts a source's meetings by the year they started, newest year first.
 * @param db The database.
 * @param sourceId The source.
 * @returns One entry per year with meetings.
 */
export async function getSourceCoverage(
  db: Db,
  sourceId: string,
): Promise<SourceYear[]> {
  const year = sql<string>`substr(start_at, 1, 4)`;
  const rows = await db
    .selectFrom("meeting")
    .select([year.as("year"), (eb) => eb.fn.countAll<number>().as("meetings")])
    .where("source_id", "=", sourceId)
    .groupBy(year)
    .orderBy(year, "desc")
    .execute();
  return rows.map((r) => ({
    year: Number(r.year),
    meetings: Number(r.meetings),
  }));
}

/**
 * The recording channels of the bodies a source maps.
 * @param db The database.
 * @param sourceId The source.
 * @returns The channels, by body name.
 */
export async function listSourceRecordingChannels(
  db: Db,
  sourceId: string,
): Promise<RecordingChannelRow[]> {
  const rows = await db
    .selectFrom("recording_channel as c")
    .innerJoin("body as b", "b.id", "c.body_id")
    .select([
      "c.id",
      "c.body_id as bodyId",
      "b.name as bodyName",
      "c.platform",
      "c.channel_id as channelId",
      "c.title_includes as titleIncludes",
      "c.lookback_days as lookbackDays",
      "c.enabled",
      "c.last_checked_at as lastCheckedAt",
      "c.last_error as lastError",
    ])
    .where((eb) =>
      eb(
        "c.body_id",
        "in",
        eb
          .selectFrom("source_body")
          .select("body_id")
          .where("source_id", "=", sourceId),
      ),
    )
    .orderBy("b.name")
    .execute();
  return rows.map((r) => Object.assign(r, { enabled: r.enabled === 1 }));
}
