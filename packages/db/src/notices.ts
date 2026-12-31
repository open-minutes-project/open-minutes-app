/**
 * What subscribers hear about: meetings and agendas, packets or
 * minutes that appeared since the last notice run. Imports stamp each new
 * row's `created_at`, so a window of creation times finds them.
 */
import { sql, type RawBuilder, type SqlBool } from "kysely";

import type { Db } from "./index.ts";
import { sameTitleMeetings } from "./meeting-label.ts";
import { conveningBodyName, withDisplayTitle } from "./meeting-title.ts";
import { wasNews } from "./news-rule.ts";
import type { ArtifactType } from "./schema.ts";

/** Documents worth an email. Video and attachments aren't. */
export const NOTICE_DOCUMENT_TYPES = [
  "agenda",
  "packet",
  "minutes",
] as const satisfies readonly ArtifactType[];

/** New documents for meetings older than this aren't news. */
export const NOTICE_DOCUMENT_MAX_AGE_MS = 14 * 24 * 60 * 60 * 1000;

/** A meeting as a notice describes it. */
export interface NoticeMeeting {
  id: string;
  title: string;
  /** The title to show; see `meetingDisplayTitle`. */
  displayTitle: string;
  startAt: string;
  /** Whether only its date is known; `startAt` is then local midnight. */
  startTimeUnknown: boolean;
  timeZone: string;
}

/** A newly published document. */
export interface NoticeDocument {
  type: (typeof NOTICE_DOCUMENT_TYPES)[number];
  meeting: NoticeMeeting;
}

/** Everything new for one body. */
export interface BodyNotice {
  body: { id: string; name: string; place: string };
  meetings: NoticeMeeting[];
  documents: NoticeDocument[];
}

/** A window of creation times, and the current time; all ISO 8601. */
interface NoticeWindow {
  after: string;
  through: string;
  now: string;
}

/**
 * Narrows notices to the bodies of one time zone that a device's owner has as
 * a favorite, with records of older meetings too.
 */
export interface NoticeAudience {
  timeZone: string;
}

/**
 * Whether a body is in the time zone and a favorite of someone with a device.
 * @param audience Which bodies count.
 * @returns A condition on `b` and `j`.
 */
function inAudience(audience: NoticeAudience): RawBuilder<SqlBool> {
  return sql<SqlBool>`j.time_zone = ${audience.timeZone} AND b.id IN (
    SELECT f.body_id FROM favorite_body f
    JOIN push_device d ON d.user_id = f.user_id
  )`;
}

const meetingColumns = [
  "b.id as bodyId",
  "b.name as bodyName",
  "j.name as place",
  "m.id",
  "m.title",
  "m.status",
  "m.start_at as startAt",
  "m.start_time_unknown as startTimeUnknown",
  "m.time_zone as timeZone",
  "m.location",
] as const;

/**
 * Upcoming meetings created in the window, once per body they convene.
 * @param db The database.
 * @param window The window.
 * @param audience Only these bodies.
 * @returns Rows by start time.
 */
async function newMeetings(
  db: Db,
  window: NoticeWindow,
  audience?: NoticeAudience,
) {
  return await db
    .selectFrom("meeting as m")
    .innerJoin("meeting_body as mb", "mb.meeting_id", "m.id")
    .innerJoin("body as b", "b.id", "mb.body_id")
    .innerJoin("jurisdiction as j", "j.id", "b.jurisdiction_id")
    .select(meetingColumns)
    .select(conveningBodyName().as("conveningBody"))
    .select(sameTitleMeetings().as("sameTitle"))
    .where("m.created_at", ">", window.after)
    .where("m.created_at", "<=", window.through)
    .where("m.start_at", ">=", window.now)
    .where("m.status", "!=", "cancelled")
    .$if(audience !== undefined, (q) => q.where(inAudience(audience!)))
    .orderBy("m.start_at")
    .execute();
}

/**
 * Agendas, packets and minutes first seen in the window, for recent meetings.
 * @param db The database.
 * @param window The window.
 * @param audience Only these bodies.
 * @returns Rows by meeting start time.
 */
async function newDocuments(
  db: Db,
  window: NoticeWindow,
  audience?: NoticeAudience,
) {
  const oldest = new Date(
    Date.parse(window.now) - NOTICE_DOCUMENT_MAX_AGE_MS,
  ).toISOString();
  return await db
    .selectFrom("artifact as a")
    .innerJoin("meeting as m", "m.id", "a.meeting_id")
    .innerJoin("meeting_body as mb", "mb.meeting_id", "m.id")
    .innerJoin("body as b", "b.id", "mb.body_id")
    .innerJoin("jurisdiction as j", "j.id", "b.jurisdiction_id")
    .select(meetingColumns)
    .select(conveningBodyName().as("conveningBody"))
    .select(sameTitleMeetings().as("sameTitle"))
    .select("a.type")
    .distinct()
    .where("a.created_at", ">", window.after)
    .where("a.created_at", "<=", window.through)
    .where("a.type", "in", NOTICE_DOCUMENT_TYPES)
    .$if(audience === undefined, (q) => q.where("m.start_at", ">=", oldest))
    .$if(audience !== undefined, (q) =>
      q
        .where(inAudience(audience!))
        .where(wasNews("a.created_at", "m.start_at")),
    )
    .orderBy("m.start_at")
    .execute();
}

/**
 * Shapes one meeting row.
 * @param row The selected row, without its body.
 * @returns The meeting, with the title to show.
 */
function toNoticeMeeting(
  row: Parameters<typeof withDisplayTitle>[0] & { id: string },
): NoticeMeeting {
  const { id, title, displayTitle, startAt, startTimeUnknown, timeZone } =
    withDisplayTitle(row);
  return { id, title, displayTitle, startAt, startTimeUnknown, timeZone };
}

/**
 * Collects what's new per body in a window of creation times.
 * @param db The database.
 * @param window The window and the current time, ISO 8601.
 * @param audience Only these bodies; every body when left out.
 * @returns One notice per body with news, by body name.
 */
export async function collectNotices(
  db: Db,
  window: NoticeWindow,
  audience?: NoticeAudience,
): Promise<BodyNotice[]> {
  const [meetings, documents] = await Promise.all([
    newMeetings(db, window, audience),
    newDocuments(db, window, audience),
  ]);
  const notices = new Map<string, BodyNotice>();
  const noticeFor = (row: {
    bodyId: string;
    bodyName: string;
    place: string;
  }) => {
    let notice = notices.get(row.bodyId);
    if (!notice) {
      notice = {
        body: { id: row.bodyId, name: row.bodyName, place: row.place },
        meetings: [],
        documents: [],
      };
      notices.set(row.bodyId, notice);
    }
    return notice;
  };
  for (const { bodyId, bodyName, place, ...meeting } of meetings) {
    noticeFor({ bodyId, bodyName, place }).meetings.push(
      toNoticeMeeting(meeting),
    );
  }
  for (const { bodyId, bodyName, place, type, ...meeting } of documents) {
    noticeFor({ bodyId, bodyName, place }).documents.push({
      type: type as NoticeDocument["type"],
      meeting: toNoticeMeeting(meeting),
    });
  }
  return [...notices.values()].toSorted((a, b) =>
    a.body.name.localeCompare(b.body.name),
  );
}

/**
 * Stores an `app_meta` value.
 * @param db The database.
 * @param key The setting.
 * @param value Its new value.
 */
export async function setMeta(
  db: Db,
  key: string,
  value: string,
): Promise<void> {
  await db
    .insertInto("app_meta")
    .values({ key, value })
    .onConflict((oc) => oc.column("key").doUpdateSet({ value }))
    .execute();
}
