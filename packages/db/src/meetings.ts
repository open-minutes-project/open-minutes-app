/**
 * Meeting lists for body pages.
 */
import { sql } from "kysely";

import type { Db } from "./index.ts";
import { localDate, zonedRanges } from "./local-dates.ts";
import { sameTitleMeetings } from "./meeting-label.ts";
import { conveningBodyName, withDisplayTitle } from "./meeting-title.ts";
import type { ArtifactType, MeetingStatus } from "./schema.ts";
import {
  transcriptStatus,
  type TranscriptStatus,
} from "./transcript-status.ts";

export interface MeetingSummary {
  id: string;
  title: string;
  /** The title to show; see `meetingDisplayTitle`. */
  displayTitle: string;
  status: MeetingStatus;
  /** UTC ISO 8601. */
  startAt: string;
  /** Whether only its date is known; `startAt` is then local midnight. */
  startTimeUnknown: boolean;
  timeZone: string;
  closed: boolean;
  /** Distinct types of the meeting's artifacts, such as `["agenda", "video"]`. */
  artifactTypes: ArtifactType[];
  /** Whether it has a transcript, or why not. */
  transcript: TranscriptStatus;
}

/**
 * The query behind every list of meetings with their records.
 * @param db The database.
 * @param now The current time, for transcript status.
 * @returns A select of rows for {@link toMeetingSummary}, from `meeting`
 *   aliased as `m`.
 */
export function selectMeetingSummaries(db: Db, now: string) {
  return db
    .selectFrom("meeting as m")
    .select([
      "m.id",
      "m.title",
      "m.status",
      "m.start_at as startAt",
      "m.start_time_unknown as startTimeUnknown",
      "m.time_zone as timeZone",
      "m.closed",
      "m.location",
      conveningBodyName().as("conveningBody"),
      sameTitleMeetings().as("sameTitle"),
      sql<
        string | null
      >`(SELECT group_concat(DISTINCT a.type) FROM artifact AS a WHERE a.meeting_id = m.id)`.as(
        "types",
      ),
      transcriptStatus(now).as("transcript"),
    ]);
}

/**
 * The query behind every body meeting list.
 * @param db The database.
 * @param bodyId A body TypeID.
 * @param now The current time, for transcript status.
 * @returns A select of meeting summary rows for the body.
 */
function bodyMeetings(db: Db, bodyId: string, now: string) {
  return selectMeetingSummaries(db, now)
    .innerJoin("meeting_body as mb", "mb.meeting_id", "m.id")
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
    upcoming: upcoming.map((row) => toMeetingSummary(row)),
    past: past.map((row) => toMeetingSummary(row)),
  };
}

/**
 * A body's latest meeting that went ahead, or that may have: one that was
 * cancelled or moved to another time is passed over.
 * @param db The database.
 * @param bodyId A body TypeID.
 * @param now The dividing moment, UTC ISO 8601; defaults to the current time.
 * @returns The meeting, or null when there's none.
 */
export async function getLatestMeeting(
  db: Db,
  bodyId: string,
  now = new Date().toISOString(),
): Promise<MeetingSummary | null> {
  const row = await bodyMeetings(db, bodyId, now)
    .where("m.start_at", "<", now)
    .where("m.status", "in", ["scheduled", "held"])
    .orderBy("m.start_at", "desc")
    .orderBy("m.id")
    .limit(1)
    .executeTakeFirst();
  return row ? toMeetingSummary(row) : null;
}

/** How many past meetings a body had in one local calendar month. */
export interface MeetingMonth {
  year: number;
  /** 1 for January. */
  month: number;
  count: number;
}

/**
 * The months a body had past meetings in, by each meeting's local date, so
 * long histories can be shown a month at a time.
 * @param db The database.
 * @param bodyId A body TypeID.
 * @param now The dividing moment, UTC ISO 8601; defaults to the current time.
 * @returns Months with meetings, latest first.
 */
export async function listPastMeetingMonths(
  db: Db,
  bodyId: string,
  now = new Date().toISOString(),
): Promise<MeetingMonth[]> {
  const rows = await db
    .selectFrom("meeting as m")
    .innerJoin("meeting_body as mb", "mb.meeting_id", "m.id")
    .select(["m.start_at as startAt", "m.time_zone as timeZone"])
    .where("mb.body_id", "=", bodyId)
    .where("m.start_at", "<", now)
    .execute();
  const counts = new Map<string, number>();
  for (const row of rows) {
    const key = localDate(row.startAt, row.timeZone).slice(0, 7);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return [...counts]
    .toSorted(([a], [b]) => b.localeCompare(a))
    .map(([key, count]) => ({
      year: Number(key.slice(0, 4)),
      month: Number(key.slice(5)),
      count,
    }));
}

/**
 * A body's past meetings in one local calendar month, most recent first.
 * @param db The database.
 * @param bodyId A body TypeID.
 * @param when The month, by each meeting's own time zone.
 * @param when.year Such as 2026.
 * @param when.month 1 for January.
 * @param now The dividing moment, UTC ISO 8601; defaults to the current time.
 * @returns The meetings.
 */
export async function listPastMeetingsInMonth(
  db: Db,
  bodyId: string,
  when: { year: number; month: number },
  now = new Date().toISOString(),
): Promise<MeetingSummary[]> {
  const zones = await db
    .selectFrom("meeting as m")
    .innerJoin("meeting_body as mb", "mb.meeting_id", "m.id")
    .select("m.time_zone as timeZone")
    .distinct()
    .where("mb.body_id", "=", bodyId)
    .execute();
  const lastDay = new Date(Date.UTC(when.year, when.month, 0))
    .toISOString()
    .slice(0, 10);
  const ranges = zonedRanges(
    zones.map((z) => z.timeZone),
    `${lastDay.slice(0, 7)}-01`,
    lastDay,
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
  return rows.map((row) => toMeetingSummary(row));
}

/**
 * Shapes one meeting row.
 * @param row The selected row.
 * @returns The summary.
 */
export function toMeetingSummary(row: {
  id: string;
  title: string;
  conveningBody: string | null;
  location: string | null;
  sameTitle: string;
  status: MeetingStatus;
  startAt: string;
  startTimeUnknown: number;
  timeZone: string;
  closed: number;
  types: string | null;
  transcript: TranscriptStatus;
}): MeetingSummary {
  const { closed, types, ...rest } = row;
  return Object.assign(withDisplayTitle(rest), {
    closed: closed === 1,
    artifactTypes: types ? (types.split(",").toSorted() as ArtifactType[]) : [],
  });
}

/**
 * A bounded page across upcoming and past meetings with a stable tie breaker.
 * @param db The database.
 * @param bodyId The public body.
 * @param page One-based page.
 * @returns Newest first, with a flag for another page.
 */
export async function publicMeetingPage(db: Db, bodyId: string, page: number) {
  const pageSize = 25;
  const rows = await bodyMeetings(db, bodyId, new Date().toISOString())
    .orderBy("m.start_at", "desc")
    .orderBy("m.id")
    .offset((page - 1) * pageSize)
    .limit(pageSize + 1)
    .execute();
  return {
    page,
    pageSize,
    hasMore: rows.length > pageSize,
    rows: rows.slice(0, pageSize).map((row) => toMeetingSummary(row)),
  };
}
