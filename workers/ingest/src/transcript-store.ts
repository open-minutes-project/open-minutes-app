/**
 * Saves a transcript for one meeting's recording: a `transcript` artifact and
 * version, and the parsed lines. The file itself isn't kept.
 */
import {
  newTypeId,
  recordArtifactVersion,
  saveTranscript,
  type Db,
  type TranscriptOrigin,
  type TranscriptSegment,
  type VideoRef,
} from "@pma/db";

import { byteLength, sha256Hex } from "./blobs.ts";

/** What saving a transcript needs. */
export interface TranscriptStoreDeps {
  db: Db;
  now?: () => Date;
}

/** One transcript of a recording. */
export interface TranscriptFile {
  title: string;
  origin: TranscriptOrigin;
  /** Kept on the artifact; `youtubeId` is added. */
  extras: Record<string, unknown>;
  /** Where the file was retrieved from, or the audio it was made from. */
  sourceUrl: string;
  /** The file's text, hashed to spot a changed file. */
  text: string;
  mediaType: string;
  segments: TranscriptSegment[];
}

/**
 * Finds the meeting's transcript of a video, or adds one.
 * @param db The database.
 * @param video The meeting's recording.
 * @param file The transcript.
 * @returns The transcript artifact's ID.
 */
async function ensureTranscriptArtifact(
  db: Db,
  video: VideoRef,
  file: TranscriptFile,
): Promise<string> {
  const existing = await db
    .selectFrom("artifact")
    .select("id")
    .where("meeting_id", "=", video.meetingId)
    .where("type", "=", "transcript")
    .where(
      (eb) => eb.fn("json_extract", ["extras", eb.val("$.youtubeId")]),
      "=",
      video.youtubeId,
    )
    .executeTakeFirst();
  if (existing) return existing.id;
  const id = newTypeId("artifact");
  await db
    .insertInto("artifact")
    .values({
      id,
      meeting_id: video.meetingId,
      type: "transcript",
      title: file.title,
      origin: file.origin,
      sequence: video.sequence,
      extras: JSON.stringify({ ...file.extras, youtubeId: video.youtubeId }),
    })
    .execute();
  return id;
}

/**
 * Saves a transcript of a meeting's recording. A file with a new hash adds a
 * version and replaces the parsed lines.
 * @param deps What it's saved to.
 * @param video The meeting's recording.
 * @param file The transcript.
 * @returns Nothing.
 */
export async function storeTranscript(
  deps: TranscriptStoreDeps,
  video: VideoRef,
  file: TranscriptFile,
): Promise<void> {
  const artifactId = await ensureTranscriptArtifact(deps.db, video, file);
  const version = await recordArtifactVersion(deps.db, {
    artifactId,
    sourceUrl: file.sourceUrl,
    retrievedAt: (deps.now?.() ?? new Date()).toISOString(),
    mediaType: file.mediaType,
    byteSize: byteLength(file.text),
    contentHash: await sha256Hex(file.text),
  });
  await saveTranscript(deps.db, {
    artifactId,
    versionId: version.id,
    segments: file.segments,
  });
}
