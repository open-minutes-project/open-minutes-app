/**
 * Speech-to-text with Workers AI Whisper (#37), for recordings the Internet
 * Archive mirrors without captions. The audio is read from the Archive in
 * byte ranges, about 90 seconds at a time, and never stored: the Archive
 * keeps it, so it can be transcribed again. The Workflow in
 * `transcribe-workflow.ts` runs one chunk per step.
 */
import {
  finishTranscriptionJob,
  listVideosOf,
  type TranscriptSegment,
} from "@pma/db";
import type { PluginFetch } from "@pma/source-sdk";

import { archiveFileUrl } from "./captions.ts";
import {
  storeTranscript,
  type TranscriptStoreDeps,
} from "./transcript-store.ts";

/** The Whisper model; see docs/research/recordings-and-costs.md. */
export const WHISPER_MODEL = "@cf/openai/whisper-large-v3-turbo";

/** Bytes per request. At the Archive's 96 kbps MP3s, about 87 seconds. */
export const CHUNK_BYTES = 1024 * 1024;

/** What the Workflow is started with. */
export interface TranscribeParams {
  youtubeId: string;
  archiveItem: string;
  audioFile: string;
  /** The MP3's size and length, from the Archive's metadata. */
  bytes: number;
  seconds: number;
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

/** What Whisper returns that's used here. */
export interface WhisperResult {
  text: string;
  segments?: { start?: number; text?: string }[];
}

/** Sends base64 audio to Whisper. */
export type SpeechToText = (
  audio: string,
  initialPrompt?: string,
) => Promise<WhisperResult>;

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
 * @param deps The polite fetch and Whisper.
 * @param deps.fetch The polite fetch.
 * @param deps.transcribe Whisper.
 * @param params The recording.
 * @param chunk The byte range.
 * @param previous The last words of the chunk before, so a sentence cut at the
 * boundary reads on.
 * @returns Its lines, timed from the start of the recording.
 */
export async function transcribeChunk(
  deps: { fetch: PluginFetch; transcribe: SpeechToText },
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
  const audio = toBase64(new Uint8Array(await res.arrayBuffer()));
  const result = await deps.transcribe(audio, previous);
  const segments = result.segments ?? [{ start: 0, text: result.text }];
  return segments.flatMap((s) => {
    const text = s.text?.trim() ?? "";
    if (!text) return [];
    return [
      { start: chunk.offsetMs + Math.round((s.start ?? 0) * 1000), text },
    ];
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
 * Writes lines as WebVTT, each cue running until the next line starts.
 * @param segments The lines, in order.
 * @returns The file's text.
 */
export function toWebVtt(segments: TranscriptSegment[]): string {
  const cues = segments.map((s, i) => {
    const end = segments[i + 1]?.start ?? s.start + 5000;
    return `${vttTime(s.start)} --> ${vttTime(Math.max(end, s.start))}\n${s.text}`;
  });
  return `WEBVTT\n\n${cues.join("\n\n")}\n`;
}

/**
 * Saves the transcript for every meeting with the recording, and marks the
 * job done.
 * @param deps Where it's saved.
 * @param params The recording.
 * @param parts Each chunk's lines, in order.
 * @returns How many meetings got the transcript.
 */
export async function finishTranscription(
  deps: TranscriptStoreDeps,
  params: TranscribeParams,
  parts: TranscriptSegment[][],
): Promise<number> {
  const segments = parts.flat();
  if (segments.length === 0) {
    await finishTranscriptionJob(deps.db, params.youtubeId, {
      error: "Whisper heard no speech",
      at: deps.now?.() ?? new Date(),
    });
    return 0;
  }
  const videos = await listVideosOf(deps.db, params.youtubeId);
  for (const video of videos) {
    // oxlint-disable-next-line no-await-in-loop -- a handful of meetings at most
    await storeTranscript(deps, video, {
      title: "Speech recognition (Whisper)",
      origin: "machine",
      extras: {
        archiveItem: params.archiveItem,
        via: "workers-ai",
        model: WHISPER_MODEL,
      },
      sourceUrl: archiveFileUrl(params.archiveItem, params.audioFile),
      text: toWebVtt(segments),
      mediaType: "text/vtt",
      segments,
    });
  }
  await finishTranscriptionJob(deps.db, params.youtubeId, {
    at: deps.now?.() ?? new Date(),
  });
  return videos.length;
}
