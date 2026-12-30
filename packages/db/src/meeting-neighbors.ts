/**
 * The meetings on either side of one, for a page about a meeting that was
 * cancelled.
 */
import type { Db } from "./index.ts";
import { sameTitleMeetings } from "./meeting-label.ts";
import { conveningBodyName, withDisplayTitle } from "./meeting-title.ts";

/** A meeting named in a link. */
export interface MeetingNeighbor {
  id: string;
  title: string;
  /** The title to show; see `meetingDisplayTitle`. */
  displayTitle: string;
  startAt: string;
  timeZone: string;
}

/** The meetings before and after one. */
export interface MeetingNeighbors {
  previous: MeetingNeighbor | null;
  next: MeetingNeighbor | null;
}

/**
 * A body's previous and next meetings by start time. Meetings that were
 * cancelled or moved to another time are skipped, since nobody can go to them.
 * @param db The database.
 * @param bodyId A body TypeID, such as a meeting's convening body.
 * @param startAt When the meeting between them starts, UTC ISO 8601.
 * @returns Each neighbor, or null where there's none.
 */
export async function getMeetingNeighbors(
  db: Db,
  bodyId: string,
  startAt: string,
): Promise<MeetingNeighbors> {
  const base = db
    .selectFrom("meeting as m")
    .innerJoin("meeting_body as mb", "mb.meeting_id", "m.id")
    .select([
      "m.id",
      "m.title",
      "m.status",
      "m.start_at as startAt",
      "m.start_time_unknown as startTimeUnknown",
      "m.time_zone as timeZone",
      "m.location",
      conveningBodyName().as("conveningBody"),
      sameTitleMeetings().as("sameTitle"),
    ])
    .where("mb.body_id", "=", bodyId)
    .where("m.status", "in", ["scheduled", "held"])
    .limit(1);
  const [previous, next] = await Promise.all([
    base
      .where("m.start_at", "<", startAt)
      .orderBy("m.start_at", "desc")
      .orderBy("m.id")
      .executeTakeFirst(),
    base
      .where("m.start_at", ">", startAt)
      .orderBy("m.start_at")
      .orderBy("m.id")
      .executeTakeFirst(),
  ]);
  return {
    previous: previous ? toNeighbor(withDisplayTitle(previous)) : null,
    next: next ? toNeighbor(withDisplayTitle(next)) : null,
  };
}

/**
 * Keeps only what a link needs.
 * @param row The meeting's row.
 * @returns The neighbor.
 */
function toNeighbor(row: MeetingNeighbor): MeetingNeighbor {
  const { id, title, displayTitle, startAt, timeZone } = row;
  return { id, title, displayTitle, startAt, timeZone };
}
