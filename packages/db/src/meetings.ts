/**
 * Meeting lists for body pages.
 */
import { sql } from "kysely";

import type { Db } from "./index.ts";
import { zonedRanges } from "./local-dates.ts";
import type { ArtifactType, MeetingStatus } from "./schema.ts";
import {
  transcriptStatus,
  type TranscriptStatus,
} from "./transcript-status.ts";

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
  /** Whether it has a transcript, or why not. */
  transcript: TranscriptStatus;
}

/**
 * The query behind every body meeting list.
 * @param db The database.
 * @param bodyId A body TypeID.
 * @param now The current time, for transcript status.
 * @returns A select of meeting summary rows for the body.
 */
function bodyMeetings(db: Db, bodyId: string, now: string) {
  return db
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
      transcriptStatus(now).as("transcript"),
    ])
    .where("mb.body_id", "=", bodyId);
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
  const base = bodyMeetings(db, bodyId, now);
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

/** How many past meetings a body held in one local calendar year. */
export interface MeetingYear {
  year: number;
  count: number;
}

/**
 * The years a body held past meetings in, by each meeting's local date, so
 * long histories can be shown a year at a time.
 * @param db The database.
 * @param bodyId A body TypeID.
 * @param now The dividing moment, UTC ISO 8601; defaults to the current time.
 * @returns Years with meetings, latest first.
 */
export async function listPastMeetingYears(
  db: Db,
  bodyId: string,
  now = new Date().toISOString(),
): Promise<MeetingYear[]> {
  const rows = await db
    .selectFrom("meeting as m")
    .innerJoin("meeting_body as mb", "mb.meeting_id", "m.id")
    .select(["m.start_at as startAt", "m.time_zone as timeZone"])
    .where("mb.body_id", "=", bodyId)
    .where("m.start_at", "<", now)
    .execute();
  const counts = new Map<number, number>();
  for (const row of rows) {
    const year = Number(localDate(row.startAt, row.timeZone).slice(0, 4));
    counts.set(year, (counts.get(year) ?? 0) + 1);
  }
  return [...counts]
    .map(([year, count]) => ({ year, count }))
    .toSorted((a, b) => b.year - a.year);
}

/**
 * A body's past meetings in one local calendar year, most recent first.
 * @param db The database.
 * @param bodyId A body TypeID.
 * @param year The year, by each meeting's own time zone.
 * @param now The dividing moment, UTC ISO 8601; defaults to the current time.
 * @returns The meetings.
 */
export async function listPastMeetingsInYear(
  db: Db,
  bodyId: string,
  year: number,
  now = new Date().toISOString(),
): Promise<MeetingSummary[]> {
  const zones = await db
    .selectFrom("meeting as m")
    .innerJoin("meeting_body as mb", "mb.meeting_id", "m.id")
    .select("m.time_zone as timeZone")
    .distinct()
    .where("mb.body_id", "=", bodyId)
    .execute();
  const ranges = zonedRanges(
    zones.map((z) => z.timeZone),
    `${year}-01-01`,
    `${year}-12-31`,
  );
  if (ranges.length === 0) return [];
  const rows = await bodyMeetings(db, bodyId, now)
    .where("m.start_at", "<", now)
    .where((eb) =>
      eb.or(
        ranges.map((r) =>
          eb.and([
            eb("m.time_zone", "=", r.timeZone),
            eb("m.start_at", ">=", r.start!),
            eb("m.start_at", "<", r.end!),
          ]),
        ),
      ),
    )
    .orderBy("m.start_at", "desc")
    .execute();
  return rows.map((row) => toSummary(row));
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
  transcript: TranscriptStatus;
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
