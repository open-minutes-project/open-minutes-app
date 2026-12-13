/**
 * DistrictView transcripts for matched NCSD videos (#55). The dataset's tar
 * part is streamed from Dataverse once and the channel's files kept in R2.
 */
import {
  listPendingBackfillTranscripts,
  setBackfillTranscript,
  type BackfillVideoRow,
  type Db,
  type TranscriptSegment,
} from "@pma/db";
import type { PluginFetch } from "@pma/source-sdk";

import type { BlobStore } from "./blobs.ts";
import { parseTimestamp } from "./caption-files.ts";
import { CHANNEL_ID, DATASET, DOI_URL, PART_URL } from "./districtview-data.ts";
import type { DocumentStore } from "./documents.ts";
import { gunzipText, readTar } from "./tar.ts";
import { storeTranscript } from "./transcript-store.ts";

/** What importing transcripts runs against. */
export interface TranscriptImportDeps {
  db: Db;
  /** Where the extracted transcripts are kept (the raw payload bucket). */
  raw: BlobStore;
  documents: DocumentStore;
  fetch: PluginFetch;
  now?: () => Date;
}

/**
 * R2 key of one video's extracted transcript.
 * @param youtubeId The video.
 * @returns The key.
 */
function transcriptKey(youtubeId: string): string {
  return `${DATASET}/transcripts/${youtubeId}.txt`;
}

/**
 * Streams DistrictView's transcript part once and keeps the channel's files
 * in R2.
 * @param deps What the backfill runs against.
 * @returns How many transcripts were kept.
 */
async function extractTranscripts(deps: TranscriptImportDeps): Promise<number> {
  const res = await deps.fetch(PART_URL);
  if (!res.ok || !res.body) {
    throw new Error(`${PART_URL} answered ${res.status}`);
  }
  const prefix = `${CHANNEL_ID}__`;
  let kept = 0;
  for await (const file of readTar(res.body, (n) => n.startsWith(prefix))) {
    const youtubeId = file.name
      .slice(prefix.length)
      .replace(/\.txt(?:\.gz)?$/u, "");
    const text = file.name.endsWith(".gz")
      ? await gunzipText(file.bytes)
      : new TextDecoder().decode(file.bytes);
    await deps.raw.put(transcriptKey(youtubeId), text, {
      httpMetadata: { contentType: "text/plain; charset=utf-8" },
    });
    kept += 1;
  }
  return kept;
}

/**
 * Parses DistrictView's transcript lines, such as `[0:01:05] Roll call.`.
 * @param text The file.
 * @returns The lines in order; empty when YouTube had no captions.
 */
export function parseDistrictViewTranscript(text: string): TranscriptSegment[] {
  return text.split("\n").flatMap((line) => {
    const match = /^\[(\d+:\d{2}:\d{2})\]\s*(.*)$/u.exec(line.trim());
    if (!match) return [];
    const start = parseTimestamp(match[1]!);
    const words = match[2]!.trim();
    return Number.isNaN(start) || !words ? [] : [{ start, text: words }];
  });
}

/**
 * Imports the transcript of one matched video.
 * @param deps What the backfill runs against.
 * @param video The video.
 * @param text Its transcript file.
 * @returns Whether a transcript was saved.
 */
async function importTranscript(
  deps: TranscriptImportDeps,
  video: BackfillVideoRow,
  text: string,
): Promise<boolean> {
  const segments = parseDistrictViewTranscript(text);
  if (segments.length === 0) {
    await setBackfillTranscript(deps.db, video.youtube_id, "none");
    return false;
  }
  await storeTranscript(
    deps,
    { meetingId: video.meeting_id!, youtubeId: video.youtube_id, sequence: 1 },
    {
      title: "Captions",
      origin: "platform_captions",
      extras: { via: DATASET, dataset: DOI_URL },
      sourceUrl: DOI_URL,
      text,
      mediaType: "text/plain",
      segments,
    },
  );
  await setBackfillTranscript(deps.db, video.youtube_id, "imported");
  return true;
}

/**
 * Imports transcripts for matched videos, extracting them first if R2 doesn't
 * have them yet.
 * @param deps What the backfill runs against.
 * @returns How many were imported.
 */
export async function importTranscripts(
  deps: TranscriptImportDeps,
): Promise<number> {
  const pending = await listPendingBackfillTranscripts(deps.db, DATASET);
  if (pending.length === 0) return 0;
  if (!(await deps.raw.get(transcriptKey(pending[0]!.youtube_id)))) {
    await extractTranscripts(deps);
  }
  let imported = 0;
  for (const video of pending) {
    // oxlint-disable-next-line no-await-in-loop -- one meeting at a time
    const file = await deps.raw.get(transcriptKey(video.youtube_id));
    if (!file) {
      // oxlint-disable-next-line no-await-in-loop -- see above
      await setBackfillTranscript(deps.db, video.youtube_id, "none");
      continue;
    }
    // oxlint-disable-next-line no-await-in-loop -- see above
    if (await importTranscript(deps, video, await file.text())) imported += 1;
  }
  return imported;
}
