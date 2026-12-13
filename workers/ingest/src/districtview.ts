/**
 * NCSD recordings backfill from DistrictView (#55). DistrictView (CC0) lists
 * the district's YouTube videos from July 2020 with their automatic captions.
 * Each video is matched to a board meeting by date; a matched video becomes
 * the meeting's `video` artifact, and its captions a transcript. Videos that
 * match nothing stay in `video_backfill` for review, and are tried again on
 * every run, since older meetings arrive with the archive backfill.
 *
 * The transcripts are read once from DistrictView's tar part on Dataverse
 * (about 270 MB, streamed) and kept in R2, so later matches don't fetch it
 * again. YouTube is never fetched.
 */
import {
  addBackfillVideos,
  listJurisdictionMeetings,
  listUnmatchedBackfill,
  localDate,
  newTypeId,
  setBackfillMatch,
  type BackfillMeeting,
  type Db,
  type BackfillVideoRow,
} from "@pma/db";

import { DATASET, NCSD_JURISDICTION, videos } from "./districtview-data.ts";
import {
  importTranscripts,
  type TranscriptImportDeps,
} from "./districtview-transcripts.ts";

/** What the backfill runs against. */
export type BackfillDeps = TranscriptImportDeps;

/** What one run did. */
export interface BackfillSummary {
  matched: number;
  unmatched: number;
  transcripts: number;
}

/** How long after a meeting starts an undated upload may still be it. */
const UNDATED_WINDOW_MS = 3 * 24 * 60 * 60 * 1000;

/**
 * Picks a video's meeting. A dated video matches meetings on that local date;
 * an undated one, meetings that started up to three days before it was
 * published. Budget Committee videos go to the Budget Committee and other
 * videos to other bodies; one candidate left is a match.
 * @param video The video.
 * @param meetings The jurisdiction's meetings around its date.
 * @returns The meeting, or why there is none.
 */
export function matchBackfillVideo(
  video: Pick<BackfillVideoRow, "title" | "published_at" | "meeting_date">,
  meetings: BackfillMeeting[],
): { meetingId: string } | { reason: string } {
  const published = Date.parse(video.published_at);
  const onDate = meetings.filter((m) =>
    video.meeting_date
      ? localDate(m.startAt, m.timeZone) === video.meeting_date
      : Date.parse(m.startAt) <= published &&
        published - Date.parse(m.startAt) <= UNDATED_WINDOW_MS,
  );
  const budget = /budget committee/iu.test(video.title);
  const candidates = onDate.filter(
    (m) => /budget committee/iu.test(m.bodyName) === budget,
  );
  if (candidates.length === 1) return { meetingId: candidates[0]!.id };
  if (candidates.length > 1) return { reason: "several meetings that day" };
  return {
    reason:
      onDate.length > 0 ? "no meeting of that body" : "no meeting that day",
  };
}

/**
 * The window of meetings a video could match.
 * @param video The video.
 * @returns UTC instants, generous by a day either side.
 */
function window(
  video: Pick<BackfillVideoRow, "published_at" | "meeting_date">,
): [string, string] {
  const day = 86_400_000;
  const anchor = Date.parse(
    video.meeting_date ? `${video.meeting_date}T12:00:00Z` : video.published_at,
  );
  const from = video.meeting_date ? anchor - day : anchor - UNDATED_WINDOW_MS;
  return [new Date(from).toISOString(), new Date(anchor + day).toISOString()];
}

/**
 * Adds the video artifact to its meeting, unless it's there already.
 * @param db The database.
 * @param video The video.
 * @param meetingId The meeting.
 * @param now The current time.
 * @returns Nothing.
 */
async function addVideoArtifact(
  db: Db,
  video: BackfillVideoRow,
  meetingId: string,
  now: Date,
): Promise<void> {
  const stored = await db
    .selectFrom("artifact")
    .select(["id", "extras"])
    .where("meeting_id", "=", meetingId)
    .where("type", "=", "video")
    .execute();
  const same = stored.some(
    (a) =>
      (JSON.parse(a.extras) as { youtubeId?: string }).youtubeId ===
      video.youtube_id,
  );
  if (same) return;
  const id = newTypeId("artifact");
  await db
    .insertInto("artifact")
    .values({
      id,
      meeting_id: meetingId,
      type: "video",
      title: video.title,
      sequence: stored.length + 1,
      extras: JSON.stringify({
        youtubeId: video.youtube_id,
        published: video.published_at,
        via: DATASET,
      }),
    })
    .execute();
  await db
    .insertInto("artifact_version")
    .values({
      id: newTypeId("artifact_version"),
      artifact_id: id,
      source_url: `https://www.youtube.com/watch?v=${video.youtube_id}`,
      retrieved_at: now.toISOString(),
    })
    .execute();
}

/**
 * Matches every unmatched video, adding video artifacts for new matches.
 * @param db The database.
 * @param now The current time.
 * @returns How many matched and how many are still unmatched.
 */
async function matchVideos(
  db: Db,
  now: Date,
): Promise<{ matched: number; unmatched: number }> {
  const result = { matched: 0, unmatched: 0 };
  for (const video of await listUnmatchedBackfill(db, DATASET)) {
    const [from, to] = window(video);
    // oxlint-disable-next-line no-await-in-loop -- about 140 small queries, once a run
    const meetings = await listJurisdictionMeetings(
      db,
      video.jurisdiction_id,
      from,
      to,
    );
    const match = matchBackfillVideo(video, meetings);
    // oxlint-disable-next-line no-await-in-loop -- see above
    await setBackfillMatch(db, video.youtube_id, match, now);
    if ("meetingId" in match) {
      // oxlint-disable-next-line no-await-in-loop -- see above
      await addVideoArtifact(db, video, match.meetingId, now);
      result.matched += 1;
    } else {
      result.unmatched += 1;
    }
  }
  return result;
}

/**
 * Runs the backfill: adds the dataset's videos, matches what it can, and
 * imports their transcripts. Safe to run again; it only does what's new.
 * @param deps What it runs against.
 * @returns Counts for the log.
 */
export async function runDistrictViewBackfill(
  deps: BackfillDeps,
): Promise<BackfillSummary> {
  const now = deps.now?.() ?? new Date();
  const jurisdiction = await deps.db
    .selectFrom("jurisdiction")
    .select("id")
    .where("id", "=", NCSD_JURISDICTION)
    .executeTakeFirst();
  if (!jurisdiction) return { matched: 0, unmatched: 0, transcripts: 0 };
  await addBackfillVideos(deps.db, DATASET, NCSD_JURISDICTION, videos, now);
  const matches = await matchVideos(deps.db, now);
  return { ...matches, transcripts: await importTranscripts(deps) };
}
