/**
 * Saves transcripts: a `transcript` artifact and version per meeting, and the
 * parsed lines. Shared by the ingest Worker (caption files, Workers AI and
 * Cohere jobs) and the web app (results posted by transcription workers).
 * The file itself isn't kept.
 */
import { recordArtifactVersion } from "./artifacts.ts";
import type { Db } from "./index.ts";
import type { TranscriptionEngine, TranscriptOrigin } from "./schema.ts";
import type { TranscriptSegment } from "./transcript-lines.ts";
import { finishTranscriptionJob, listVideosOf } from "./transcription.ts";
import type { VideoRef } from "./transcription.ts";
import { saveTranscript } from "./transcripts.ts";
import { newTypeId } from "./typeid.ts";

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
  /** The model that made it, for a machine transcript. */
  model?: string;
}

/**
 * SHA-256 of some text, as lowercase hex.
 * @param text The text, hashed as UTF-8.
 * @returns 64 hex characters.
 */
export async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(text),
  );
  return [...new Uint8Array(digest)]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

/**
 * Finds the meeting's transcript of a video with the same origin, or adds one.
 * A machine transcript made again by another engine keeps its artifact, with
 * the new title and extras; platform captions stay a separate artifact so
 * machine text is never labeled as captions.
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
  const extras = JSON.stringify({ ...file.extras, youtubeId: video.youtubeId });
  const existing = await db
    .selectFrom("artifact")
    .select(["id", "origin"])
    .where("meeting_id", "=", video.meetingId)
    .where("type", "=", "transcript")
    .where("origin", "=", file.origin)
    .where(
      (eb) => eb.fn("json_extract", ["extras", eb.val("$.youtubeId")]),
      "=",
      video.youtubeId,
    )
    .executeTakeFirst();
  if (existing) {
    if (file.origin === "machine") {
      await db
        .updateTable("artifact")
        .set({ title: file.title, extras })
        .where("id", "=", existing.id)
        .execute();
    }
    return existing.id;
  }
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
      extras,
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
    byteSize: new TextEncoder().encode(file.text).byteLength,
    contentHash: await sha256Hex(file.text),
  });
  await saveTranscript(deps.db, {
    artifactId,
    versionId: version.id,
    segments: file.segments,
    model: file.model ?? null,
  });
}

/**
 * Zero-pads a number.
 * @param n The number.
 * @param width Digits.
 * @returns Such as "05".
 */
function pad(n: number, width = 2): string {
  return String(n).padStart(width, "0");
}

/**
 * Formats a time for WebVTT.
 * @param ms Milliseconds.
 * @returns `HH:MM:SS.mmm`.
 */
function vttTime(ms: number): string {
  const h = Math.floor(ms / 3_600_000);
  const m = Math.floor((ms % 3_600_000) / 60_000);
  const s = Math.floor((ms % 60_000) / 1000);
  return `${pad(h)}:${pad(m)}:${pad(s)}.${pad(ms % 1000, 3)}`;
}

/**
 * Writes lines as WebVTT, each cue running until the next line starts, with
 * a voice span (`<v Speaker 2>`) on lines that have a speaker.
 * @param segments The lines, in order.
 * @returns The file's text.
 */
export function toWebVtt(segments: TranscriptSegment[]): string {
  const cues = segments.map((s, i) => {
    const end = segments[i + 1]?.start ?? s.start + 5000;
    const voice = s.speaker === undefined ? "" : `<v Speaker ${s.speaker}>`;
    return `${vttTime(s.start)} --> ${vttTime(Math.max(end, s.start))}\n${voice}${s.text}`;
  });
  return `WEBVTT\n\n${cues.join("\n\n")}\n`;
}

/** The parts of a finished speech-to-text job shared by every audio source. */
export interface MachineTranscriptBase {
  youtubeId: string;
  engine: TranscriptionEngine;
  model: string;
  segments: TranscriptSegment[];
  /** The model that numbered the speakers, when the lines have them. */
  diarizer?: string | null;
  /** The targeted transcription job run, when one requested it. */
  jobRunId?: string | null;
}

/** A finished speech-to-text job, ready to save. */
export type MachineTranscript = MachineTranscriptBase &
  (
    | {
        audioSource: "archive";
        /** The Archive item and MP3 it was made from. */
        archiveItem: string;
        audioFile: string;
      }
    | { audioSource: "youtube" }
  );

/**
 * The Internet Archive's URL for a file in an item.
 * @param item The item.
 * @param file The file's name.
 * @returns Its download URL.
 */
export function archiveDownloadUrl(item: string, file: string): string {
  return `https://archive.org/download/${encodeURIComponent(item)}/${encodeURIComponent(file)}`;
}

/**
 * The canonical public YouTube URL for a video.
 * @param youtubeId The video ID.
 * @returns Its watch URL, without playlist or time parameters.
 */
export function youtubeWatchUrl(youtubeId: string): string {
  return `https://www.youtube.com/watch?v=${encodeURIComponent(youtubeId)}`;
}

/**
 * Saves a machine transcript for every meeting with the recording, and marks
 * the job done; with no lines, marks it failed.
 * @param deps Where it's saved.
 * @param result The job's output.
 * @returns How many meetings got the transcript.
 */
export async function saveMachineTranscript(
  deps: TranscriptStoreDeps,
  result: MachineTranscript,
): Promise<number> {
  const at = deps.now?.() ?? new Date();
  const segments = result.segments.filter((s) => s.text.trim() !== "");
  if (segments.length === 0) {
    await finishTranscriptionJob(deps.db, result.youtubeId, {
      error: "The model heard no speech",
      at,
      jobRunId: result.jobRunId ?? null,
    });
    return 0;
  }
  const videos = await listVideosOf(deps.db, result.youtubeId);
  for (const video of videos) {
    const fromArchive = result.audioSource === "archive";
    // oxlint-disable-next-line no-await-in-loop -- a handful of meetings at most
    await storeTranscript(deps, video, {
      title: "Speech recognition",
      origin: "machine",
      extras: {
        ...(fromArchive
          ? { archiveItem: result.archiveItem }
          : { audioSource: "youtube" }),
        via: result.engine,
        model: result.model,
        ...(result.diarizer ? { diarizer: result.diarizer } : {}),
      },
      sourceUrl: fromArchive
        ? archiveDownloadUrl(result.archiveItem, result.audioFile)
        : youtubeWatchUrl(result.youtubeId),
      text: toWebVtt(segments),
      mediaType: "text/vtt",
      segments,
      model: result.model,
    });
  }
  await finishTranscriptionJob(deps.db, result.youtubeId, {
    at,
    model: result.model,
    meetings: videos.length,
    jobRunId: result.jobRunId ?? null,
  });
  return videos.length;
}
