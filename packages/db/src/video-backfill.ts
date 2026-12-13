import type { Selectable } from "kysely";

/**
 * Recording backfills (issue #55): videos from a dataset such as DistrictView,
 * the meetings they're matched to, and what's left for a person to review.
 */
import type { Db } from "./index.ts";
import type { BackfillTranscript, VideoBackfillTable } from "./schema.ts";

/** A stored backfill video. */
export type BackfillVideoRow = Selectable<VideoBackfillTable>;

/** A video as a dataset lists it. */
export interface BackfillVideo {
  youtubeId: string;
  title: string;
  publishedAt: string;
  meetingDate: string | null;
}

/** D1 allows 100 bound values per statement; rows have 7. */
const ROWS_PER_INSERT = 14;

/**
 * Adds a dataset's videos, keeping matches already made.
 * @param db The database.
 * @param dataset Such as `districtview-v16`.
 * @param jurisdictionId The government whose videos they are.
 * @param videos The videos.
 * @param now The current time.
 * @returns Nothing.
 */
export async function addBackfillVideos(
  db: Db,
  dataset: string,
  jurisdictionId: string,
  videos: BackfillVideo[],
  now: Date,
): Promise<void> {
  for (let i = 0; i < videos.length; i += ROWS_PER_INSERT) {
    const rows = videos.slice(i, i + ROWS_PER_INSERT).map((v) => ({
      youtube_id: v.youtubeId,
      dataset,
      jurisdiction_id: jurisdictionId,
      title: v.title,
      published_at: v.publishedAt,
      meeting_date: v.meetingDate,
      checked_at: now.toISOString(),
    }));
    // oxlint-disable-next-line no-await-in-loop -- a few small inserts, in order
    await db
      .insertInto("video_backfill")
      .values(rows)
      .onConflict((oc) => oc.column("youtube_id").doNothing())
      .execute();
  }
}

/**
 * Lists a dataset's videos with no meeting yet.
 * @param db The database.
 * @param dataset The dataset.
 * @returns The rows, oldest first.
 */
export async function listUnmatchedBackfill(
  db: Db,
  dataset?: string,
): Promise<BackfillVideoRow[]> {
  return await db
    .selectFrom("video_backfill")
    .selectAll()
    .where("meeting_id", "is", null)
    .$if(dataset !== undefined, (q) => q.where("dataset", "=", dataset!))
    .orderBy("published_at")
    .execute();
}

/**
 * Records a match, or why there isn't one.
 * @param db The database.
 * @param youtubeId The video.
 * @param result The meeting, or the reason.
 * @param result.meetingId The matched meeting.
 * @param result.reason Why nothing matched.
 * @param now The current time.
 * @returns Nothing.
 */
export async function setBackfillMatch(
  db: Db,
  youtubeId: string,
  result: { meetingId: string } | { reason: string },
  now: Date,
): Promise<void> {
  await db
    .updateTable("video_backfill")
    .set({
      meeting_id: "meetingId" in result ? result.meetingId : null,
      unmatched_reason: "reason" in result ? result.reason : null,
      checked_at: now.toISOString(),
    })
    .where("youtube_id", "=", youtubeId)
    .execute();
}

/**
 * Lists matched videos whose transcript hasn't been imported.
 * @param db The database.
 * @param dataset The dataset.
 * @returns The rows.
 */
export async function listPendingBackfillTranscripts(
  db: Db,
  dataset: string,
): Promise<BackfillVideoRow[]> {
  return await db
    .selectFrom("video_backfill")
    .selectAll()
    .where("dataset", "=", dataset)
    .where("meeting_id", "is not", null)
    .where("transcript", "=", "pending")
    .execute();
}

/**
 * Records a video's transcript as imported, or as not existing.
 * @param db The database.
 * @param youtubeId The video.
 * @param status The outcome.
 * @returns Nothing.
 */
export async function setBackfillTranscript(
  db: Db,
  youtubeId: string,
  status: BackfillTranscript,
): Promise<void> {
  await db
    .updateTable("video_backfill")
    .set({ transcript: status })
    .where("youtube_id", "=", youtubeId)
    .execute();
}

/** A meeting a backfill video may belong to. */
export interface BackfillMeeting {
  id: string;
  title: string;
  startAt: string;
  timeZone: string;
  /** The convening body's name. */
  bodyName: string;
}

/**
 * Lists a jurisdiction's meetings that started in a window, by convening
 * body.
 * @param db The database.
 * @param jurisdictionId The government.
 * @param from First instant, UTC ISO 8601.
 * @param to Last instant.
 * @returns The meetings, earliest first.
 */
export async function listJurisdictionMeetings(
  db: Db,
  jurisdictionId: string,
  from: string,
  to: string,
): Promise<BackfillMeeting[]> {
  return await db
    .selectFrom("meeting as m")
    .innerJoin("meeting_body as mb", "mb.meeting_id", "m.id")
    .innerJoin("body as b", "b.id", "mb.body_id")
    .select([
      "m.id",
      "m.title",
      "m.start_at as startAt",
      "m.time_zone as timeZone",
      "b.name as bodyName",
    ])
    .where("mb.position", "=", 0)
    .where("b.jurisdiction_id", "=", jurisdictionId)
    .where("m.start_at", ">=", from)
    .where("m.start_at", "<=", to)
    .orderBy("m.start_at")
    .execute();
}

/**
 * Lists a jurisdiction's held meetings since a date that have no recording,
 * for the review list.
 * @param db The database.
 * @param jurisdictionId The government.
 * @param from First instant, UTC ISO 8601.
 * @param to Last instant.
 * @returns The meetings, earliest first.
 */
export async function listMeetingsWithoutVideo(
  db: Db,
  jurisdictionId: string,
  from: string,
  to: string,
): Promise<BackfillMeeting[]> {
  return await db
    .selectFrom("meeting as m")
    .innerJoin("meeting_body as mb", "mb.meeting_id", "m.id")
    .innerJoin("body as b", "b.id", "mb.body_id")
    .select([
      "m.id",
      "m.title",
      "m.start_at as startAt",
      "m.time_zone as timeZone",
      "b.name as bodyName",
    ])
    .where("mb.position", "=", 0)
    .where("b.jurisdiction_id", "=", jurisdictionId)
    .where("m.start_at", ">=", from)
    .where("m.start_at", "<=", to)
    .where("m.status", "not in", ["cancelled", "rescheduled"])
    .where(({ not, exists, selectFrom }) =>
      not(
        exists(
          selectFrom("artifact as a")
            .select("a.id")
            .whereRef("a.meeting_id", "=", "m.id")
            .where("a.type", "=", "video"),
        ),
      ),
    )
    .orderBy("m.start_at")
    .execute();
}

/** What an admin reviews after a backfill. */
export interface BackfillReview {
  /** Dataset videos with no meeting yet, and why. */
  unmatched: BackfillVideoRow[];
  /** Held meetings in the datasets' date ranges that have no recording. */
  withoutVideo: BackfillMeeting[];
}

/**
 * Gathers the backfill review: unmatched videos, and meetings without a
 * recording between each jurisdiction's first and last dataset video.
 * @param db The database.
 * @returns Both lists.
 */
export async function getBackfillReview(db: Db): Promise<BackfillReview> {
  const ranges = await db
    .selectFrom("video_backfill")
    .select(({ fn }) => [
      "jurisdiction_id as jurisdictionId",
      fn.min("published_at").as("from"),
      fn.max("published_at").as("to"),
    ])
    .groupBy("jurisdiction_id")
    .execute();
  const lists = await Promise.all(
    ranges.map(
      async (r) =>
        await listMeetingsWithoutVideo(db, r.jurisdictionId, r.from, r.to),
    ),
  );
  return {
    unmatched: await listUnmatchedBackfill(db),
    withoutVideo: lists.flat(),
  };
}
