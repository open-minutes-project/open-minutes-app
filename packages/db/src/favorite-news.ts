/**
 * What the site lately found for an account's favorite bodies. Only for the
 * account's owner; see `favorites.ts`.
 */
import { sql } from "kysely";

import { idList } from "./id-list.ts";
import type { Db } from "./index.ts";
import { localDate } from "./local-dates.ts";
import { sameTitleMeetings } from "./meeting-label.ts";
import { conveningBodyName, withDisplayTitle } from "./meeting-title.ts";
import { NEWS_RECORD_TYPES, wasNews } from "./news-rule.ts";
import type { MeetingStatus, TranscriptOrigin } from "./schema.ts";

/** How far back the page looks. */
export const FAVORITE_NEWS_DAYS = 30;

/** A body's entries shown for one day; the rest are only counted. */
const entriesPerBody = 5;

/** Entries after which no older day is started, to bound the page. */
const maxEntries = 300;

/** The meeting itself, or one of its records. */
type NewsKind = "meeting" | (typeof NEWS_RECORD_TYPES)[number];

/** Something found for a meeting. */
export interface NewsItem {
  kind: NewsKind;
  /** Transcripts only: where the text came from. */
  origin: TranscriptOrigin | null;
  /** When the site first found it, or the last of several; UTC ISO 8601. */
  foundAt: string;
}

/** A meeting, as an entry shows it. */
export interface NewsMeeting {
  id: string;
  title: string;
  /** The title to show; see `meetingDisplayTitle`. */
  displayTitle: string;
  status: MeetingStatus;
  startAt: string;
  startTimeUnknown: boolean;
  timeZone: string;
}

/** What was found on one day for one body. */
export interface BodyNews {
  body: { id: string; name: string; place: string };
  entries: { meeting: NewsMeeting; items: NewsItem[] }[];
  /** Meetings left out, and when the last thing for any was found. */
  more: { count: number; foundAt: string } | null;
}

/** One day's news. */
export interface NewsDay {
  /** `YYYY-MM-DD`, in each meeting's own time zone. */
  date: string;
  bodies: BodyNews[];
}

interface FoundRow extends NewsItem {
  meetingId: string;
  startAt: string;
  timeZone: string;
  bodyId: string;
  body: string;
  place: string;
}

/** One meeting's finds on one day. */
interface Entry {
  row: FoundRow;
  foundAt: string;
  items: NewsItem[];
}

/**
 * Everything found lately for an account's favorites. A joint meeting comes
 * once, under the first of its bodies that's a favorite. The plus sign keeps
 * SQLite from reading the site's every record through the index on agenda
 * items, instead of only these meetings'.
 * @param db The database.
 * @param userId The account.
 * @param since The oldest find to include, UTC ISO 8601.
 * @returns One row per meeting or record, latest find first.
 */
async function foundRows(
  db: Db,
  userId: string,
  since: string,
): Promise<FoundRow[]> {
  const { rows } = await sql<FoundRow>`
    WITH mine AS (
      SELECT mb.meeting_id, mb.body_id, min(mb.position)
      FROM favorite_body f JOIN meeting_body mb ON mb.body_id = f.body_id
      WHERE f.user_id = ${userId} GROUP BY mb.meeting_id
    ), found AS (
      SELECT mine.body_id, m.id, m.start_at, m.time_zone,
        'meeting' AS kind, NULL AS origin, m.created_at AS found_at
      FROM mine JOIN meeting m ON m.id = mine.meeting_id
      WHERE m.created_at >= ${since} AND ${wasNews("m.created_at", "m.start_at")}
      UNION ALL
      SELECT mine.body_id, m.id, m.start_at, m.time_zone,
        a.type, a.origin, a.created_at
      FROM mine JOIN meeting m ON m.id = mine.meeting_id
        JOIN artifact a ON a.meeting_id = m.id
      WHERE a.type IN (${sql.join(NEWS_RECORD_TYPES)})
        AND +a.agenda_item_id IS NULL AND a.created_at >= ${since}
        AND ${wasNews("a.created_at", "m.start_at")}
    )
    SELECT n.id AS meetingId, n.start_at AS startAt, n.time_zone AS timeZone,
      n.kind, n.origin, n.found_at AS foundAt,
      b.id AS bodyId, b.name AS body, j.name AS place
    FROM found n JOIN body b ON b.id = n.body_id
      JOIN jurisdiction j ON j.id = b.jurisdiction_id
    ORDER BY n.found_at DESC, n.start_at, n.id`.execute(db);
  return rows;
}

const kindOrder: NewsKind[] = ["meeting", ...NEWS_RECORD_TYPES];

/**
 * Joins one meeting's finds, naming each kind once.
 * @param rows Its rows for one day, latest first.
 * @returns The entry.
 */
function toEntry(rows: FoundRow[]): Entry {
  const items = new Map<string, NewsItem>();
  for (const { kind, origin, foundAt } of rows) {
    const key = `${kind} ${origin}`;
    if (!items.has(key)) items.set(key, { kind, origin, foundAt });
  }
  return {
    row: rows[0]!,
    foundAt: rows[0]!.foundAt,
    items: [...items.values()].toSorted(
      (a, b) => kindOrder.indexOf(a.kind) - kindOrder.indexOf(b.kind),
    ),
  };
}

/**
 * Groups rows by a key, keeping their order.
 * @param rows The rows.
 * @param key What to group by.
 * @returns The groups, by first appearance.
 */
function groups<T>(rows: T[], key: (row: T) => string): [string, T[]][] {
  const found = new Map<string, T[]>();
  for (const row of rows) {
    const group = found.get(key(row));
    if (group) group.push(row);
    else found.set(key(row), [row]);
  }
  return [...found];
}

/**
 * The meetings named by some entries.
 * @param db The database.
 * @param ids The meetings.
 * @returns Each meeting by ID.
 */
async function newsMeetings(
  db: Db,
  ids: string[],
): Promise<Map<string, NewsMeeting>> {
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
    ])
    .where("m.id", "in", idList(ids))
    .execute();
  return new Map(rows.map((row) => [row.id, withDisplayTitle(row)]));
}

/**
 * What the site found in the last 30 days for an account's favorites. Days
 * and bodies come latest find first.
 * @param db The database.
 * @param userId The account.
 * @param now The current time, UTC ISO 8601.
 * @returns The days with news, and whether older ones were left out.
 */
export async function listFavoriteNews(
  db: Db,
  userId: string,
  now = new Date().toISOString(),
): Promise<{ days: NewsDay[]; cut: boolean }> {
  const since = new Date(Date.parse(now) - FAVORITE_NEWS_DAYS * 86_400_000);
  const rows = await foundRows(db, userId, since.toISOString());
  const all = groups(rows, (r) => localDate(r.foundAt, r.timeZone)).toSorted(
    ([a], [b]) => b.localeCompare(a),
  );
  const days: { date: string; bodies: [Entry[], Entry[]][] }[] = [];
  let shown = 0;
  for (const [date, found] of all) {
    if (shown >= maxEntries) break;
    const bodies = groups(found, (r) => r.bodyId).map(
      ([, ofBody]): [Entry[], Entry[]] => {
        const entries = groups(ofBody, (r) => r.meetingId).map(([, r]) =>
          toEntry(r),
        );
        return [
          entries.slice(0, entriesPerBody),
          entries.slice(entriesPerBody),
        ];
      },
    );
    shown += bodies.reduce((sum, [entries]) => sum + entries.length, 0);
    days.push({ date, bodies });
  }
  const meetings = await newsMeetings(
    db,
    days.flatMap((day) =>
      day.bodies.flatMap(([entries]) => entries.map((e) => e.row.meetingId)),
    ),
  );
  return {
    cut: days.length < all.length,
    days: days.map(({ date, bodies }) => ({
      date,
      bodies: bodies.map((body) => toBodyNews(body, meetings)),
    })),
  };
}

/**
 * Shapes one body's day.
 * @param entries The entries to show, at least one, then those only counted.
 * @param meetings The meetings shown, by ID.
 * @returns The body's news.
 */
function toBodyNews(
  entries: [Entry[], Entry[]],
  meetings: Map<string, NewsMeeting>,
): BodyNews {
  const [shown, folded] = entries;
  const { bodyId, body, place } = shown[0]!.row;
  return {
    body: { id: bodyId, name: body, place },
    // One deleted since the first query is left out.
    entries: shown.flatMap(({ row, items }) => {
      const meeting = meetings.get(row.meetingId);
      return meeting ? [{ meeting, items }] : [];
    }),
    more: folded[0]
      ? { count: folded.length, foundAt: folded[0].foundAt }
      : null,
  };
}
