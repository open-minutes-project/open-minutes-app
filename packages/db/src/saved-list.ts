/** The list of what an account saved, a page at a time. */
import { sql } from "kysely";

import type { Db, MeetingStatus } from "./index.ts";
import { sameTitleMeetings } from "./meeting-label.ts";
import { conveningBodyName, withDisplayTitle } from "./meeting-title.ts";
import { momentOf, type Moment } from "./saved.ts";

/** Items on a page. Each moment's transcript has to be read to show it. */
export const savedPageSize = 50;

/** A saved meeting's details, as they are now. */
export interface SavedMeeting {
  id: string;
  title: string;
  /** The title to show; see `meetingDisplayTitle`. */
  displayTitle: string;
  status: MeetingStatus;
  /** UTC ISO 8601. */
  startAt: string;
  /** Whether only its date is known. */
  startTimeUnknown: boolean;
  timeZone: string;
  /** The convening body and its place, if it has one. */
  body: string | null;
  place: string | null;
}

/** What was saved from one meeting. */
export interface SavedGroup {
  meetingId: string;
  /** `null` when the meeting no longer exists. */
  meeting: SavedMeeting | null;
  /** Whether the meeting itself was saved, and not only moments in it. */
  whole: boolean;
  /** In the order they were said. */
  moments: Moment[];
}

/**
 * One page of an account's saved items, in the list's order.
 * @param db The database.
 * @param userId The account.
 * @param page From 1.
 * @returns The stored rows: the latest meeting's first, and those of meetings
 *   that no longer exist last.
 */
async function pageOfItems(db: Db, userId: string, page: number) {
  return await db
    .selectFrom("saved_item as s")
    .leftJoin("meeting as m", "m.id", "s.meeting_id")
    .leftJoin("artifact as a", "a.id", "s.artifact_id")
    .select(["s.meeting_id", "s.artifact_id", "s.start_ms"])
    .where("s.user_id", "=", userId)
    .orderBy(sql`m.start_at IS NULL`)
    .orderBy("m.start_at", "desc")
    .orderBy("s.meeting_id")
    // The meeting itself, then each recording's moments in turn.
    .orderBy(sql`s.artifact_id <> ''`)
    .orderBy(sql`a.sequence IS NULL`)
    .orderBy("a.sequence")
    .orderBy("s.start_ms")
    .orderBy("s.artifact_id")
    .limit(savedPageSize)
    .offset((page - 1) * savedPageSize)
    .execute();
}

/**
 * Something about a meeting's convening body. The calling query must alias
 * the meeting table as `m`.
 * @param column The body's name, or its place's.
 * @returns A correlated subquery.
 */
function convening(column: "b.name" | "j.name") {
  return sql<string | null>`(
    SELECT ${sql.ref(column)} FROM meeting_body AS mb
    INNER JOIN body AS b ON b.id = mb.body_id
    INNER JOIN jurisdiction AS j ON j.id = b.jurisdiction_id
    WHERE mb.meeting_id = m.id ORDER BY mb.position, b.name LIMIT 1)`;
}

/**
 * Reads the meetings on a page.
 * @param db The database.
 * @param ids Their IDs, no more than a page of them.
 * @returns Those that exist, by ID.
 */
async function readMeetings(
  db: Db,
  ids: string[],
): Promise<Map<string, SavedMeeting>> {
  if (ids.length === 0) return new Map();
  const rows = await db
    .selectFrom("meeting as m")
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
      convening("b.name").as("body"),
      convening("j.name").as("place"),
    ])
    .where("m.id", "in", ids)
    .execute();
  return new Map(rows.map((row) => [row.id, withDisplayTitle(row)]));
}

/**
 * Lists what an account saved, grouped by meeting. A meeting whose items run
 * past the end of a page is on the next one too.
 * @param db The database.
 * @param userId The account.
 * @param page From 1.
 * @returns How many items there are in all, and the page's meetings.
 */
export async function listSaved(
  db: Db,
  userId: string,
  page = 1,
): Promise<{ total: number; groups: SavedGroup[] }> {
  const [count, rows] = await Promise.all([
    db
      .selectFrom("saved_item")
      .select(({ fn }) => fn.countAll<number>().as("n"))
      .where("user_id", "=", userId)
      .executeTakeFirstOrThrow(),
    pageOfItems(db, userId, page),
  ]);
  const byMeeting = Map.groupBy(rows, (row) => row.meeting_id);
  const meetings = await readMeetings(db, [...byMeeting.keys()]);
  return {
    total: count.n,
    groups: [...byMeeting].map(([meetingId, items]) => {
      const moments = items.map((item) => momentOf(item));
      return {
        meetingId,
        meeting: meetings.get(meetingId) ?? null,
        whole: moments.includes(null),
        moments: moments.filter((moment) => moment !== null),
      };
    }),
  };
}
