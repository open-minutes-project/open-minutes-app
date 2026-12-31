/**
 * Recording channels (`recording_channel`): where a body posts recordings its
 * meeting platform doesn't link, on a YouTube channel or in one of its
 * playlists. The ingest Worker matches its recent uploads to the body's
 * meetings and links each match as a `video` artifact.
 * Video is linked, never stored.
 */
import type { Db } from "./index.ts";
import { newTypeId } from "./typeid.ts";

/** A channel to check. */
export interface RecordingChannel {
  id: string;
  bodyId: string;
  platform: "youtube";
  /** A YouTube channel's ID (`UC…`) or a playlist's (`PL…`). */
  channelId: string;
  titleIncludes: string;
  lookbackDays: number;
}

/** A meeting a channel's upload may be the recording of. */
export interface RecordingCandidate {
  id: string;
  title: string;
  startAt: string;
  timeZone: string;
  location: string | null;
  /** Titles of its agenda items, to tell meetings on one day apart. */
  agendaTitles: string[];
  /** Its recordings: YouTube IDs, or the artifact's ID for other videos. */
  videoIds: string[];
}

/** An upload linked as a meeting's recording. */
export interface LinkedVideo {
  youtubeId: string;
  title: string;
  /** When it was published, UTC ISO 8601. */
  published: string;
  /** Where the match came from, such as `recording-channel`. */
  via: string;
}

/**
 * Enabled channels.
 * @param db The database.
 * @returns Each channel.
 */
export async function listRecordingChannels(
  db: Db,
): Promise<RecordingChannel[]> {
  return await db
    .selectFrom("recording_channel")
    .select([
      "id",
      "body_id as bodyId",
      "platform",
      "channel_id as channelId",
      "title_includes as titleIncludes",
      "lookback_days as lookbackDays",
    ])
    .where("enabled", "=", 1)
    .orderBy("id")
    .execute();
}

/**
 * Open, uncancelled meetings a body convened between two instants, with the
 * recordings they already have: a day's other meetings help tell which one an
 * upload records.
 * @param db The database.
 * @param bodyId The body.
 * @param from First start, UTC ISO 8601.
 * @param to Last start, UTC ISO 8601.
 * @returns The meetings, oldest first.
 */
export async function listRecordingCandidates(
  db: Db,
  bodyId: string,
  from: string,
  to: string,
): Promise<RecordingCandidate[]> {
  const meetings = db
    .selectFrom("meeting as m")
    .innerJoin("meeting_body as mb", "mb.meeting_id", "m.id")
    .where("mb.body_id", "=", bodyId)
    .where("mb.position", "=", 0)
    .where("m.closed", "=", 0)
    .where("m.status", "!=", "cancelled")
    .where("m.start_at", ">=", from)
    .where("m.start_at", "<=", to);
  const rows = await meetings
    .select([
      "m.id",
      "m.title",
      "m.start_at as startAt",
      "m.time_zone as timeZone",
      "m.location",
    ])
    .orderBy("m.start_at")
    .execute();
  const items = await meetings
    .innerJoin("agenda_item as i", "i.meeting_id", "m.id")
    .select(["i.meeting_id as meetingId", "i.title"])
    .execute();
  const videos = await meetings
    .innerJoin("artifact as a", "a.meeting_id", "m.id")
    .select(["a.id", "a.meeting_id as meetingId", "a.extras"])
    .where("a.type", "=", "video")
    .execute();
  return rows.map((row) =>
    Object.assign(row, {
      agendaTitles: items
        .filter((i) => i.meetingId === row.id)
        .map((i) => i.title),
      videoIds: videos
        .filter((v) => v.meetingId === row.id)
        .map(
          (v) =>
            (JSON.parse(v.extras) as { youtubeId?: string }).youtubeId ?? v.id,
        ),
    }),
  );
}

/**
 * Links an upload as a meeting's recording, unless that upload is already
 * linked, and marks a scheduled meeting held: the recording proves it (ADR
 * 0003).
 * @param db The database.
 * @param meetingId The meeting.
 * @param video The upload.
 * @param now The current time.
 * @returns Whether it was added.
 */
export async function addLinkedVideo(
  db: Db,
  meetingId: string,
  video: LinkedVideo,
  now: Date,
): Promise<boolean> {
  const stored = await db
    .selectFrom("artifact")
    .select(["id", "extras"])
    .where("meeting_id", "=", meetingId)
    .where("type", "=", "video")
    .execute();
  const same = stored.some(
    (a) =>
      (JSON.parse(a.extras) as { youtubeId?: string }).youtubeId ===
      video.youtubeId,
  );
  if (same) return false;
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
        youtubeId: video.youtubeId,
        published: video.published,
        via: video.via,
      }),
    })
    .execute();
  await db
    .insertInto("artifact_version")
    .values({
      id: newTypeId("artifact_version"),
      artifact_id: id,
      source_url: `https://www.youtube.com/watch?v=${video.youtubeId}`,
      retrieved_at: now.toISOString(),
    })
    .execute();
  await markHeld(db, meetingId);
  return true;
}

/**
 * Marks a scheduled meeting held, now that its recording proves it.
 * @param db The database.
 * @param meetingId The meeting.
 */
async function markHeld(db: Db, meetingId: string): Promise<void> {
  await db
    .updateTable("meeting")
    .set({ status: "held" })
    .where("id", "=", meetingId)
    .where("status", "=", "scheduled")
    .execute();
}

/**
 * Records a channel check's outcome.
 * @param db The database.
 * @param id The channel.
 * @param now When it was checked.
 * @param error What went wrong, or null.
 */
export async function markChannelChecked(
  db: Db,
  id: string,
  now: Date,
  error: string | null,
): Promise<void> {
  await db
    .updateTable("recording_channel")
    .set({ last_checked_at: now.toISOString(), last_error: error })
    .where("id", "=", id)
    .execute();
}

/** A channel as the admin page lists it. */
export interface RecordingChannelRow extends RecordingChannel {
  bodyName: string;
  enabled: boolean;
  lastCheckedAt: string | null;
  lastError: string | null;
}

/**
 * Every channel, for the admin page.
 * @param db The database.
 * @returns Channels by body name.
 */
export async function listRecordingChannelRows(
  db: Db,
): Promise<RecordingChannelRow[]> {
  const rows = await db
    .selectFrom("recording_channel as c")
    .innerJoin("body as b", "b.id", "c.body_id")
    .select([
      "c.id",
      "c.body_id as bodyId",
      "b.name as bodyName",
      "c.platform",
      "c.channel_id as channelId",
      "c.title_includes as titleIncludes",
      "c.lookback_days as lookbackDays",
      "c.enabled",
      "c.last_checked_at as lastCheckedAt",
      "c.last_error as lastError",
    ])
    .orderBy("b.name")
    .execute();
  return rows.map((r) => Object.assign(r, { enabled: r.enabled === 1 }));
}

/**
 * Adds a channel.
 * @param db The database.
 * @param channel Its fields.
 * @returns Its ID.
 */
export async function addRecordingChannel(
  db: Db,
  channel: Omit<RecordingChannel, "id">,
): Promise<string> {
  const id = newTypeId("recording_channel");
  await db
    .insertInto("recording_channel")
    .values({
      id,
      body_id: channel.bodyId,
      platform: channel.platform,
      channel_id: channel.channelId,
      title_includes: channel.titleIncludes,
      lookback_days: channel.lookbackDays,
    })
    .execute();
  return id;
}

/**
 * Removes a channel. Recordings it linked stay.
 * @param db The database.
 * @param id The channel.
 * @returns Whether it existed.
 */
export async function removeRecordingChannel(
  db: Db,
  id: string,
): Promise<boolean> {
  const result = await db
    .deleteFrom("recording_channel")
    .where("id", "=", id)
    .executeTakeFirst();
  return result.numDeletedRows > 0n;
}
