/**
 * The meetings, and moments in their transcripts, that an account saved. Only
 * the account's owner may see them: never count them in public, or show them
 * to admins, in the API or in downloads. Changing one writes no audit event.
 */
import { sql } from "kysely";

import type { Db } from "./index.ts";

/** Most items an account can save. */
export const maxSaved = 500;

/** A paragraph of a transcript. */
export interface Moment {
  /** The transcript's artifact. */
  artifactId: string;
  /** Milliseconds into the recording. */
  start: number;
}

/** A meeting, or a moment in one. */
export interface SavedItem {
  meetingId: string;
  /** `null` for the meeting itself. */
  moment: Moment | null;
}

/**
 * How an item is stored.
 * @param item The item.
 * @param item.meetingId The meeting.
 * @param item.moment The moment in it, if it's one.
 * @returns Its columns, besides the account.
 */
function columnsOf({ meetingId, moment }: SavedItem) {
  return {
    meeting_id: meetingId,
    artifact_id: moment?.artifactId ?? "",
    start_ms: moment?.start ?? 0,
  };
}

/**
 * Reads a stored item's moment.
 * @param row The stored columns.
 * @param row.artifact_id The transcript, or empty.
 * @param row.start_ms Where the paragraph starts.
 * @returns The moment; `null` for the meeting itself.
 */
export function momentOf(row: {
  artifact_id: string;
  start_ms: number;
}): Moment | null {
  return row.artifact_id
    ? { artifactId: row.artifact_id, start: row.start_ms }
    : null;
}

/**
 * Whether something can be saved: the meeting exists and, for a moment, the
 * transcript is one of its own.
 * @param db The database.
 * @param item The item.
 * @returns `true` when it does.
 */
export async function canBeSaved(db: Db, item: SavedItem): Promise<boolean> {
  const { meetingId, moment } = item;
  const row = moment
    ? await db
        .selectFrom("artifact as a")
        .innerJoin("transcript as t", "t.artifact_id", "a.id")
        .select("a.id")
        .where("a.id", "=", moment.artifactId)
        .where("a.meeting_id", "=", meetingId)
        .executeTakeFirst()
    : await db
        .selectFrom("meeting")
        .select("id")
        .where("id", "=", meetingId)
        .executeTakeFirst();
  return row !== undefined;
}

/**
 * Saves a meeting or a moment. Saving it again changes nothing.
 * @param db The database.
 * @param userId The account.
 * @param item Something {@link canBeSaved}.
 * @returns `false` when the account has no room for it.
 */
export async function saveItem(
  db: Db,
  userId: string,
  item: SavedItem,
): Promise<boolean> {
  const { meeting_id, artifact_id, start_ms } = columnsOf(item);
  // Counted in the same statement, so two requests can't pass the limit.
  await sql`
    INSERT INTO saved_item (user_id, meeting_id, artifact_id, start_ms)
    SELECT ${userId}, ${meeting_id}, ${artifact_id}, ${start_ms}
    WHERE (SELECT count(*) FROM saved_item WHERE user_id = ${userId}) < ${maxSaved}
    ON CONFLICT DO NOTHING`.execute(db);
  const row = await db
    .selectFrom("saved_item")
    .select("meeting_id")
    .where("user_id", "=", userId)
    .where("meeting_id", "=", meeting_id)
    .where("artifact_id", "=", artifact_id)
    .where("start_ms", "=", start_ms)
    .executeTakeFirst();
  return row !== undefined;
}

/**
 * Removes a saved meeting or moment.
 * @param db The database.
 * @param userId The account.
 * @param item The item. Its meeting may be gone.
 * @returns Nothing.
 */
export async function removeSaved(
  db: Db,
  userId: string,
  item: SavedItem,
): Promise<void> {
  const { meeting_id, artifact_id, start_ms } = columnsOf(item);
  await db
    .deleteFrom("saved_item")
    .where("user_id", "=", userId)
    .where("meeting_id", "=", meeting_id)
    .where("artifact_id", "=", artifact_id)
    .where("start_ms", "=", start_ms)
    .execute();
}

/**
 * Removes a meeting and every moment in it, such as when it no longer exists.
 * @param db The database.
 * @param userId The account.
 * @param meetingId The meeting.
 * @returns Nothing.
 */
export async function removeAllSavedIn(
  db: Db,
  userId: string,
  meetingId: string,
): Promise<void> {
  await db
    .deleteFrom("saved_item")
    .where("user_id", "=", userId)
    .where("meeting_id", "=", meetingId)
    .execute();
}

/** What an account saved from one meeting. */
export interface SavedInMeeting {
  /** Whether the meeting itself is saved. */
  meeting: boolean;
  moments: Moment[];
}

/**
 * Reads what an account saved from one meeting.
 * @param db The database.
 * @param userId The account.
 * @param meetingId The meeting.
 * @returns Whether it's saved, and which moments are.
 */
export async function savedInMeeting(
  db: Db,
  userId: string,
  meetingId: string,
): Promise<SavedInMeeting> {
  const rows = await db
    .selectFrom("saved_item")
    .select(["artifact_id", "start_ms"])
    .where("user_id", "=", userId)
    .where("meeting_id", "=", meetingId)
    .execute();
  const moments = rows.map((row) => momentOf(row));
  return {
    meeting: moments.includes(null),
    moments: moments.filter((moment) => moment !== null),
  };
}
