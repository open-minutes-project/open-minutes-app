/**
 * Caption import (#36): finds each YouTube recording's mirror on the Internet
 * Archive and imports its English captions as a transcript. YouTube itself is
 * never fetched; see docs/research/captions-from-a-worker.md.
 */
import {
  listCaptionCandidates,
  newTypeId,
  recordArtifactVersion,
  recordCaptionCheck,
  saveTranscript,
  type CaptionCandidate,
  type CaptionCheckTable,
  type Db,
  type TranscriptOrigin,
} from "@pma/db";
import type { PluginFetch } from "@pma/source-sdk";

import { parseCaptionFile } from "./caption-files.ts";
import { createDocumentCache, type DocumentStore } from "./documents.ts";

const ARCHIVE = "https://archive.org";

/** What the caption import runs against. */
export interface CaptionDeps {
  db: Db;
  documents: DocumentStore;
  fetch: PluginFetch;
  now?: () => Date;
}

/** What one caption run did. */
export interface CaptionSummary {
  checked: number;
  imported: number;
  failed: number;
}

/** A caption file chosen from an Archive item. */
interface CaptionFile {
  name: string;
  origin: TranscriptOrigin;
  title: string;
}

/** What the Archive has for one video. */
interface ArchiveLookup {
  item: string | null;
  captions: CaptionFile | null;
  audio: string | null;
}

/**
 * Fetches JSON from the Archive.
 * @param fetch The polite fetch.
 * @param url The URL.
 * @returns The parsed body.
 */
async function getJson(fetch: PluginFetch, url: string): Promise<unknown> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url} answered ${res.status}`);
  return await res.json();
}

/**
 * Picks the caption file to import. YouTube's English captions, copied by
 * the Archive's uploader, come first; the Archive's own speech recognition is
 * the fallback, labeled machine-generated.
 * @param names The item's file names.
 * @returns The file, or null if there are no English captions.
 */
export function pickCaptionFile(names: string[]): CaptionFile | null {
  const youtube = names.find((n) => n.endsWith(".en.vtt"));
  if (youtube) {
    return { name: youtube, origin: "platform_captions", title: "Captions" };
  }
  const asr = names.find((n) => n.endsWith(".en.asr.srt"));
  if (asr) {
    return {
      name: asr,
      origin: "machine",
      title: "Speech recognition (Internet Archive)",
    };
  }
  return null;
}

/**
 * Looks a YouTube video up on the Archive.
 * @param fetch The polite fetch.
 * @param youtubeId The video.
 * @returns The mirroring item and its caption and audio files, if any.
 */
async function lookUp(
  fetch: PluginFetch,
  youtubeId: string,
): Promise<ArchiveLookup> {
  const query = new URLSearchParams({
    q: `youtube-id:"${youtubeId}"`,
    "fl[]": "identifier",
    rows: "1",
    output: "json",
  });
  const found = (await getJson(
    fetch,
    `${ARCHIVE}/advancedsearch.php?${query}`,
  )) as { response?: { docs?: { identifier?: string }[] } };
  const item = found.response?.docs?.[0]?.identifier ?? null;
  if (!item) return { item: null, captions: null, audio: null };
  const metadata = (await getJson(
    fetch,
    `${ARCHIVE}/metadata/${encodeURIComponent(item)}`,
  )) as { files?: { name?: string }[] };
  const names = (metadata.files ?? []).flatMap((f) =>
    typeof f.name === "string" ? [f.name] : [],
  );
  return {
    item,
    captions: pickCaptionFile(names),
    audio: names.find((n) => n.endsWith(".mp3")) ?? null,
  };
}

/**
 * The download URL of a file in an Archive item.
 * @param item The item identifier.
 * @param file The file name.
 * @returns The URL.
 */
export function archiveFileUrl(item: string, file: string): string {
  return `${ARCHIVE}/download/${encodeURIComponent(item)}/${encodeURIComponent(file)}`;
}

/**
 * Finds the meeting's transcript of a video, or adds one.
 * @param db The database.
 * @param video The recording.
 * @param file The caption file it comes from.
 * @param item The Archive item.
 * @returns The transcript artifact's ID.
 */
async function ensureTranscriptArtifact(
  db: Db,
  video: CaptionCandidate,
  file: CaptionFile,
  item: string,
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
      extras: JSON.stringify({
        youtubeId: video.youtubeId,
        archiveItem: item,
        via: "internet-archive",
      }),
    })
    .execute();
  return id;
}

/**
 * Imports one caption file as the meeting's transcript of a video.
 * @param deps What the import runs against.
 * @param video The recording.
 * @param item The Archive item.
 * @param file The caption file.
 * @returns Nothing.
 */
async function importCaptions(
  deps: CaptionDeps,
  video: CaptionCandidate,
  item: string,
  file: CaptionFile,
): Promise<void> {
  const url = archiveFileUrl(item, file.name);
  const res = await deps.fetch(url);
  if (!res.ok) throw new Error(`${url} answered ${res.status}`);
  const text = await res.text();
  const segments = parseCaptionFile(text);
  if (segments.length === 0) throw new Error(`${url} has no captions`);
  const mediaType = file.name.endsWith(".vtt")
    ? "text/vtt"
    : "application/x-subrip";
  const cache = createDocumentCache({
    store: deps.documents,
    fetch: null,
    log: { debug() {}, info() {}, warn() {}, error() {} },
  });
  const copy = await cache.storeText(text, mediaType);
  const artifactId = await ensureTranscriptArtifact(deps.db, video, file, item);
  const version = await recordArtifactVersion(deps.db, {
    artifactId,
    sourceUrl: url,
    retrievedAt: (deps.now?.() ?? new Date()).toISOString(),
    mediaType,
    byteSize: copy.byteSize,
    contentHash: copy.hash,
  });
  await deps.db
    .updateTable("artifact_version")
    .set({ r2_key: copy.r2Key })
    .where("id", "=", version.id)
    .execute();
  await saveTranscript(deps.db, {
    artifactId,
    versionId: version.id,
    segments,
  });
}

/**
 * Looks one recording up and imports its captions if the Archive has them.
 * @param deps What the import runs against.
 * @param video The recording.
 * @returns The lookup to record.
 */
async function checkVideo(
  deps: CaptionDeps,
  video: CaptionCandidate,
): Promise<CaptionCheckTable> {
  const checkedAt = (deps.now?.() ?? new Date()).toISOString();
  const found = await lookUp(deps.fetch, video.youtubeId);
  const base = {
    youtube_id: video.youtubeId,
    checked_at: checkedAt,
    archive_item: found.item,
    audio_file: found.audio,
  };
  if (!found.item) return { ...base, outcome: "not_archived" };
  if (!found.captions) return { ...base, outcome: "no_captions" };
  await importCaptions(deps, video, found.item, found.captions);
  return { ...base, outcome: "captions" };
}

/**
 * Looks up recordings that are due and imports the captions found. One
 * failure is recorded and doesn't stop the rest.
 * @param deps What the import runs against.
 * @param limit The most recordings to look up in this run.
 * @returns Counts for the log.
 */
export async function runCaptions(
  deps: CaptionDeps,
  limit = 20,
): Promise<CaptionSummary> {
  const now = deps.now?.() ?? new Date();
  const due = await listCaptionCandidates(deps.db, { now, limit });
  const summary: CaptionSummary = { checked: 0, imported: 0, failed: 0 };
  for (const video of due) {
    summary.checked += 1;
    try {
      // oxlint-disable-next-line no-await-in-loop -- one at a time, to stay polite to the Archive
      const check = await checkVideo(deps, video);
      if (check.outcome === "captions") summary.imported += 1;
      // oxlint-disable-next-line no-await-in-loop -- see above
      await recordCaptionCheck(deps.db, check);
    } catch (error) {
      summary.failed += 1;
      console.error("Caption lookup failed", video.youtubeId, error);
      // oxlint-disable-next-line no-await-in-loop -- see above
      await recordCaptionCheck(deps.db, {
        youtube_id: video.youtubeId,
        checked_at: now.toISOString(),
        outcome: "failed",
        archive_item: null,
        audio_file: null,
      });
    }
  }
  return summary;
}
