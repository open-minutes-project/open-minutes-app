/**
 * A body's coverage: which meetings are missing which records.
 */
import { sql } from "kysely";

import {
  assessMeeting,
  summarizeCoverage,
  type ColumnSummary,
  type CoverageCell,
  type CoverageColumn,
  type CoverageMeetingInput,
} from "./coverage-assess.ts";
import type { Db } from "./index.ts";
import { localDate } from "./local-dates.ts";
import { sameTitleMeetings } from "./meeting-label.ts";
import { conveningBodyName, withDisplayTitle } from "./meeting-title.ts";
import type { ArtifactType, MeetingStatus } from "./schema.ts";
import { parseTypeId } from "./typeid.ts";

export interface BodyCoverage {
  meetings: (Omit<CoverageMeetingInput, "types" | "localDate"> & {
    /** The title to show; see `meetingDisplayTitle`. */
    displayTitle: string;
    cells: Record<CoverageColumn, CoverageCell>;
  })[];
  summary: Record<CoverageColumn, ColumnSummary>;
}

/**
 * A body's meetings up to a moment, latest first, with the types of their
 * meeting-level artifacts that belong to this body or to the whole meeting.
 * @param db The database.
 * @param bodyId A body TypeID.
 * @param until UTC ISO 8601; later meetings are left out.
 * @param year Only meetings held in this local calendar year.
 * @returns The meetings: the latest 200, or all of the year's.
 */
async function loadMeetings(
  db: Db,
  bodyId: string,
  until: string,
  year: number | undefined,
): Promise<(CoverageMeetingInput & { displayTitle: string })[]> {
  const rows = await db
    .selectFrom("meeting as m")
    .innerJoin("meeting_body as mb", "mb.meeting_id", "m.id")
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
      sql<string | null>`(
        SELECT group_concat(DISTINCT a.type) FROM artifact AS a
        WHERE a.meeting_id = m.id AND a.type <> 'attachment'
          AND (a.body_id IS NULL OR a.body_id = ${bodyId})
      )`.as("types"),
    ])
    .where("mb.body_id", "=", bodyId)
    .where("m.start_at", "<=", until)
    // A day either side, since the year is local; narrowed below.
    .$if(year !== undefined, (q) =>
      q
        .where("m.start_at", ">=", `${year! - 1}-12-31`)
        .where("m.start_at", "<", `${year! + 1}-01-02`),
    )
    .orderBy("m.start_at", "desc")
    .limit(year === undefined ? 200 : 1000)
    .execute();
  const meetings = rows.map(({ closed, types, ...m }) =>
    Object.assign(withDisplayTitle(m), {
      status: m.status as MeetingStatus,
      closed: closed === 1,
      localDate: localDate(m.startAt, m.timeZone),
      types: types ? (types.split(",") as ArtifactType[]) : [],
    }),
  );
  return year === undefined
    ? meetings
    : meetings.filter((m) => m.localDate.startsWith(`${year}-`));
}

/**
 * Which of a body's meetings are missing which records, with a summary per
 * kind of record. Includes meetings up to two weeks ahead, whose agendas may
 * already be due.
 * @param db The database.
 * @param bodyId A body TypeID.
 * @param now The current moment, UTC ISO 8601.
 * @param year Only this local calendar year; the latest 200 meetings if left out.
 * @returns The coverage, or `undefined` for an unknown body.
 */
export async function getBodyCoverage(
  db: Db,
  bodyId: string,
  now = new Date().toISOString(),
  year?: number,
): Promise<BodyCoverage | undefined> {
  if (!parseTypeId(bodyId, "body")) return undefined;
  const body = await db
    .selectFrom("body")
    .select("id")
    .where("id", "=", bodyId)
    .executeTakeFirst();
  if (!body) return undefined;
  const until = new Date(Date.parse(now) + 14 * 86_400_000).toISOString();
  const meetings = await loadMeetings(db, bodyId, until, year);
  const assessed = meetings.map((m) => ({
    id: m.id,
    title: m.title,
    displayTitle: m.displayTitle,
    status: m.status,
    startAt: m.startAt,
    startTimeUnknown: m.startTimeUnknown,
    timeZone: m.timeZone,
    closed: m.closed,
    cells: assessMeeting(m, now),
  }));
  return {
    meetings: assessed,
    summary: summarizeCoverage(assessed.map((m) => m.cells)),
  };
}
