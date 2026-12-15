/**
 * Speech-to-text in a Workflow, for recordings the Internet Archive mirrors
 * without captions. The audio is read from the Archive in byte ranges and
 * never stored: the Archive keeps it, so it can be transcribed again. The
 * Workflow in `transcribe-workflow.ts` runs one chunk per step; the engines
 * are in `engines.ts`.
 */
import {
  saveMachineTranscript,
  type TranscriptSegment,
  type TranscriptStoreDeps,
} from "@pma/db";
import type { PluginFetch } from "@pma/source-sdk";

import { archiveFileUrl } from "./captions.ts";
import type { Transcriber } from "./engines.ts";

export { toWebVtt } from "@pma/db";

/** Bytes per request. At the Archive's 96 kbps MP3s, about 87 seconds. */
const CHUNK_BYTES = 1024 * 1024;

/** What the Workflow is started with. */
export interface TranscribeParams {
  youtubeId: string;
  archiveItem: string;
  audioFile: string;
  /** The MP3's size and length, from the Archive's metadata. */
  bytes: number;
  seconds: number;
  /** The engine; Workers AI if absent (jobs started before engines). */
  engine?: "workers-ai" | "cohere-api";
  /** The targeted transcription job run, when one requested this recording. */
  jobRunId?: string;
}

/** One byte range of the audio. */
export interface AudioChunk {
  index: number;
  /** First byte, inclusive. */
  from: number;
  /** Last byte, inclusive. */
  to: number;
  /** Where the chunk starts in the recording, estimated from its bytes. */
  offsetMs: number;
}

/**
 * Parses the Archive's file length: seconds (`"3590.12"`) or a clock
 * (`"59:50"`, `"1:02:03"`).
 * @param length The `length` field of a file's metadata.
 * @returns Seconds, or NaN if it can't be read.
 */
export function parseLength(length: string): number {
  const parts = length.trim().split(":");
  if (parts.length > 3 || parts.some((p) => !/^\d+(?:\.\d+)?$/u.test(p))) {
    return Number.NaN;
  }
  return parts.reduce((total, part) => total * 60 + Number(part), 0);
}

/**
 * Splits the audio into byte ranges. The Archive's MP3s are constant bit
 * rate, so a range's start time is proportional to its first byte.
 * @param bytes The file's size.
 * @param seconds Its length.
 * @param chunkBytes Bytes per chunk.
 * @returns The ranges, in order.
 */
export function planChunks(
  bytes: number,
  seconds: number,
  chunkBytes = CHUNK_BYTES,
): AudioChunk[] {
  const chunks: AudioChunk[] = [];
  for (let from = 0, index = 0; from < bytes; from += chunkBytes, index++) {
    chunks.push({
      index,
      from,
      to: Math.min(from + chunkBytes, bytes) - 1,
      offsetMs: Math.round((from / bytes) * seconds * 1000),
    });
  }
  return chunks;
}

/**
 * Reads the size and length of an Archive item's MP3.
 * @param fetch The polite fetch.
 * @param item The item.
 * @param file The MP3's name.
 * @returns Its size and length, or null if the metadata lacks them.
 */
export async function readAudioInfo(
  fetch: PluginFetch,
  item: string,
  file: string,
): Promise<{ bytes: number; seconds: number } | null> {
  const url = `https://archive.org/metadata/${encodeURIComponent(item)}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url} answered ${res.status}`);
  const metadata = (await res.json()) as {
    files?: { name?: string; size?: string; length?: string }[];
  };
  const entry = metadata.files?.find((f) => f.name === file);
  const bytes = Number(entry?.size);
  const seconds = parseLength(entry?.length ?? "");
  if (!(bytes > 0) || !(seconds > 0)) return null;
  return { bytes, seconds };
}

/**
 * Base64 without Node's Buffer.
 * @param bytes The bytes.
 * @returns Their base64.
 */
export function toBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCodePoint(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}

/**
 * Transcribes one chunk of the audio.
 * @param deps The polite fetch and the engine.
 * @param deps.fetch The polite fetch.
 * @param deps.transcriber The engine.
 * @param params The recording.
 * @param chunk The byte range.
 * @param previous The last words of the chunk before, so a sentence cut at the
 * boundary reads on.
 * @returns Its lines, timed from the start of the recording.
 */
export async function transcribeChunk(
  deps: { fetch: PluginFetch; transcriber: Transcriber },
  params: TranscribeParams,
  chunk: AudioChunk,
  previous?: string,
): Promise<TranscriptSegment[]> {
  const url = archiveFileUrl(params.archiveItem, params.audioFile);
  const res = await deps.fetch(url, {
    headers: { range: `bytes=${chunk.from}-${chunk.to}` },
  });
  if (res.status !== 206) {
    throw new Error(`${url} answered ${res.status} to a range request`);
  }
  const audio = new Uint8Array(await res.arrayBuffer());
  const lines = await deps.transcriber.transcribe(audio, previous);
  return lines.flatMap((s) => {
    const text = s.text.trim();
    if (!text) return [];
    return [{ start: chunk.offsetMs + Math.round(s.start * 1000), text }];
  });
}

/**
 * Saves the transcript for every meeting with the recording, and marks the
 * job done.
 * @param deps Where it's saved.
 * @param params The recording.
 * @param parts Each chunk's lines, in order.
 * @param model The model that made them.
 * @returns How many meetings got the transcript.
 */
export async function finishTranscription(
  deps: TranscriptStoreDeps,
  params: TranscribeParams,
  parts: TranscriptSegment[][],
  model: string,
): Promise<number> {
  return await saveMachineTranscript(deps, {
    youtubeId: params.youtubeId,
    audioSource: "archive",
    archiveItem: params.archiveItem,
    audioFile: params.audioFile,
    engine: params.engine ?? "workers-ai",
    model,
    segments: parts.flat(),
    ...(params.jobRunId ? { jobRunId: params.jobRunId } : {}),
  });
}
