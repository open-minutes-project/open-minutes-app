/**
 * What a body's calendar and news feeds list.
 */
import { loadFeedBodies, type FeedBody } from "./feed-bodies.ts";
import type { Db } from "./index.ts";
import { sameTitleMeetings } from "./meeting-label.ts";
import { meetingDisplayTitle } from "./meeting-title.ts";
import type { ArtifactType, MeetingStatus } from "./schema.ts";

export interface FeedMeeting {
  id: string;
  title: string;
  /** The title to show; see `meetingDisplayTitle`. */
  displayTitle: string;
  status: MeetingStatus;
  /** UTC ISO 8601. */
  startAt: string;
  /** Whether only its date is known; `startAt` is then local midnight. */
  startTimeUnknown: boolean;
  endAt: string | null;
  timeZone: string;
  location: string | null;
  closed: boolean;
  /** The replacement meeting, for a rescheduled one whose new date is known. */
  rescheduledTo: {
    id: string;
    title: string;
    startAt: string;
    startTimeUnknown: boolean;
  } | null;
  /** Every body convened, convening body first. */
  bodies: FeedBody[];
  createdAt: string;
  updatedAt: string;
}

export interface FeedArtifact {
  id: string;
  type: ArtifactType;
  title: string | null;
  /** When the app first found it, UTC ISO 8601. */
  createdAt: string;
  meeting: {
    id: string;
    title: string;
    /** The title to show; see `meetingDisplayTitle`. */
    displayTitle: string;
    startAt: string;
    startTimeUnknown: boolean;
    timeZone: string;
    /** The convening body. */
    body: FeedBody | undefined;
  };
}

/** Artifact types announced in the news feed; attachments are too many. */
const announcedTypes: ArtifactType[] = [
  "agenda",
  "packet",
  "minutes",
  "video",
  "audio",
  "transcript",
];

/**
 * Selects a body's meetings with the columns feeds need.
 * @param db The database.
 * @param bodyId A body TypeID.
 * @returns A query to narrow and order.
 */
function selectMeetings(db: Db, bodyId: string) {
  return db
    .selectFrom("meeting as m")
    .innerJoin("meeting_body as mb", "mb.meeting_id", "m.id")
    .leftJoin("meeting as r", "r.id", "m.rescheduled_to_id")
    .select([
      "m.id",
      "m.title",
      "m.status",
      "m.start_at as startAt",
      "m.start_time_unknown as startTimeUnknown",
      "m.end_at as endAt",
      "m.time_zone as timeZone",
      "m.location",
      "m.closed",
      sameTitleMeetings().as("sameTitle"),
      "m.created_at as createdAt",
      "m.updated_at as updatedAt",
      "r.id as rId",
      "r.title as rTitle",
      "r.start_at as rStartAt",
      "r.start_time_unknown as rStartTimeUnknown",
    ])
    .where("mb.body_id", "=", bodyId);
}

type MeetingRow = Awaited<
  ReturnType<ReturnType<typeof selectMeetings>["execute"]>
>[number];

/**
 * Shapes meeting rows, adding the names of the bodies each convened.
 * @param db The database.
 * @param rows Rows from {@link selectMeetings}.
 * @returns The meetings, in the same order.
 */
async function toFeedMeetings(
  db: Db,
  rows: MeetingRow[],
): Promise<FeedMeeting[]> {
  const bodies = await loadFeedBodies(
    db,
    rows.map((r) => r.id),
  );
  return rows.map(
    ({
      closed,
      rId,
      rTitle,
      rStartAt,
      rStartTimeUnknown,
      sameTitle,
      ...rest
    }) =>
      Object.assign(rest, {
        startTimeUnknown: rest.startTimeUnknown === 1,
        displayTitle: meetingDisplayTitle(
          { ...rest, sameTitle },
          bodies.get(rest.id)?.[0]?.name ?? null,
        ),
        closed: closed === 1,
        rescheduledTo:
          rId && rTitle && rStartAt
            ? {
                id: rId,
                title: rTitle,
                startAt: rStartAt,
                startTimeUnknown: rStartTimeUnknown === 1,
              }
            : null,
        bodies: bodies.get(rest.id) ?? [],
      }),
  );
}

/**
 * A body's meetings starting on or after a moment, soonest first, for its
 * calendar feed. Cancelled and rescheduled meetings are included so
 * subscribers' calendars show the change.
 * @param db The database.
 * @param bodyId A body TypeID.
 * @param since UTC ISO 8601; meetings starting earlier are left out.
 * @returns The meetings.
 */
export async function listFeedMeetings(
  db: Db,
  bodyId: string,
  since: string,
): Promise<FeedMeeting[]> {
  const rows = await selectMeetings(db, bodyId)
    .where("m.start_at", ">=", since)
    .orderBy("m.start_at")
    .execute();
  return await toFeedMeetings(db, rows);
}

/**
 * Shapes artifact rows, adding who held each meeting.
 * @param db The database.
 * @param rows The selected rows.
 * @returns The artifacts, in the same order.
 */
async function toFeedArtifacts(
  db: Db,
  rows: (Omit<FeedArtifact, "meeting"> & {
    meetingId: string;
    meetingTitle: string;
    meetingStatus: MeetingStatus;
    meetingStartAt: string;
    startTimeUnknown: number;
    meetingTimeZone: string;
    location: string | null;
    sameTitle: string;
  })[],
): Promise<FeedArtifact[]> {
  const bodies = await loadFeedBodies(db, [
    ...new Set(rows.map((r) => r.meetingId)),
  ]);
  return rows.map(({ id, type, title, createdAt, ...row }) => {
    const [body] = bodies.get(row.meetingId) ?? [];
    const meeting = {
      title: row.meetingTitle,
      status: row.meetingStatus,
      startAt: row.meetingStartAt,
      startTimeUnknown: row.startTimeUnknown === 1,
      timeZone: row.meetingTimeZone,
      location: row.location,
      sameTitle: row.sameTitle,
    };
    return {
      id,
      type,
      title,
      createdAt,
      meeting: {
        id: row.meetingId,
        title: meeting.title,
        displayTitle: meetingDisplayTitle(meeting, body?.name ?? null),
        startAt: meeting.startAt,
        startTimeUnknown: meeting.startTimeUnknown,
        timeZone: meeting.timeZone,
        body,
      },
    };
  });
}

/**
 * What's new for a body, newest first, for its news feed: meetings as the app
 * learns of them, and agendas, packets, minutes and recordings as they're
 * found.
 * @param db The database.
 * @param bodyId A body TypeID.
 * @param limit How many of each to return at most.
 * @returns Recently added meetings and artifacts.
 */
export async function listFeedNews(
  db: Db,
  bodyId: string,
  limit = 50,
): Promise<{ meetings: FeedMeeting[]; artifacts: FeedArtifact[] }> {
  const [meetingRows, artifactRows] = await Promise.all([
    selectMeetings(db, bodyId)
      .orderBy("m.created_at", "desc")
      .limit(limit)
      .execute(),
    db
      .selectFrom("artifact as a")
      .innerJoin("meeting as m", "m.id", "a.meeting_id")
      .innerJoin("meeting_body as mb", "mb.meeting_id", "m.id")
      .select([
        "a.id",
        "a.type",
        "a.title",
        "a.created_at as createdAt",
        "m.id as meetingId",
        "m.title as meetingTitle",
        "m.start_at as meetingStartAt",
        "m.start_time_unknown as startTimeUnknown",
        "m.time_zone as meetingTimeZone",
        "m.status as meetingStatus",
        "m.location",
        sameTitleMeetings().as("sameTitle"),
      ])
      .where("mb.body_id", "=", bodyId)
      .where("a.type", "in", announcedTypes)
      .where("a.agenda_item_id", "is", null)
      .orderBy("a.created_at", "desc")
      .limit(limit)
      .execute(),
  ]);
  return {
    meetings: await toFeedMeetings(db, meetingRows),
    artifacts: await toFeedArtifacts(db, artifactRows),
  };
}
