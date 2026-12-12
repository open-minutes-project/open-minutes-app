/**
 * Meeting lists for body pages (issue #15).
 */
import { sql } from "kysely";

import type { Db } from "./index.ts";
import type { ArtifactType, MeetingStatus } from "./schema.ts";

export interface MeetingSummary {
  id: string;
  title: string;
  status: MeetingStatus;
  /** UTC ISO 8601. */
  startAt: string;
  timeZone: string;
  closed: boolean;
  /** Distinct types of the meeting's artifacts, such as `["agenda", "video"]`. */
  artifactTypes: ArtifactType[];
}

/**
 * A body's meetings, split around a moment: upcoming soonest first, past most
 * recent first.
 * @param db The database.
 * @param bodyId A body TypeID.
 * @param now The dividing moment, UTC ISO 8601; defaults to the current time.
 * @param pastLimit How many past meetings to return at most.
 * @returns Upcoming and past meetings.
 */
export async function listBodyMeetings(
  db: Db,
  bodyId: string,
  now = new Date().toISOString(),
  pastLimit = 100,
): Promise<{ upcoming: MeetingSummary[]; past: MeetingSummary[] }> {
  const base = db
    .selectFrom("meeting as m")
    .innerJoin("meeting_body as mb", "mb.meeting_id", "m.id")
    .select([
      "m.id",
      "m.title",
      "m.status",
      "m.start_at as startAt",
      "m.time_zone as timeZone",
      "m.closed",
      sql<
        string | null
      >`(SELECT group_concat(DISTINCT a.type) FROM artifact AS a WHERE a.meeting_id = m.id)`.as(
        "types",
      ),
    ])
    .where("mb.body_id", "=", bodyId);
  const [upcoming, past] = await Promise.all([
    base.where("m.start_at", ">=", now).orderBy("m.start_at").execute(),
    base
      .where("m.start_at", "<", now)
      .orderBy("m.start_at", "desc")
      .limit(pastLimit)
      .execute(),
  ]);
  return {
    upcoming: upcoming.map((row) => toSummary(row)),
    past: past.map((row) => toSummary(row)),
  };
}

/**
 * Shapes one meeting row.
 * @param row The selected row.
 * @returns The summary.
 */
function toSummary(row: {
  id: string;
  title: string;
  status: MeetingStatus;
  startAt: string;
  timeZone: string;
  closed: number;
  types: string | null;
}): MeetingSummary {
  const { closed, types, ...rest } = row;
  return Object.assign(rest, {
    closed: closed === 1,
    artifactTypes: types ? (types.split(",").toSorted() as ArtifactType[]) : [],
  });
}

/**
 * The calendar date of a moment in a time zone.
 * @param instant UTC ISO 8601, such as a meeting's `start_at`.
 * @param timeZone IANA time zone, such as `America/Los_Angeles`.
 * @returns The local date as `YYYY-MM-DD`.
 */
export function localDate(instant: string, timeZone: string): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(instant));
}
