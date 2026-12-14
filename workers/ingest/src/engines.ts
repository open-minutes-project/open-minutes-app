/**
 * The speech-to-text engines a Workflow can run: Whisper on Workers AI, and
 * Cohere Transcribe through Cohere's API. Each turns one chunk of MP3 into
 * timed lines. The third engine, a transcription worker on an admin's own
 * computer, pulls jobs from the web app instead (`tools/transcribe-worker`).
 */
import { toBase64 } from "./whisper.ts";

/** Whisper on Workers AI; see docs/research/recordings-and-costs.md. */
export const WHISPER_MODEL = "@cf/openai/whisper-large-v3-turbo";

/** Cohere's API model, with word timestamps. */
export const COHERE_MODEL = "cohere-transcribe-2.0";

const COHERE_URL = "https://api.cohere.com/v2/audio/transcriptions";

/** A line, timed in seconds from the start of its chunk. */
export interface ChunkLine {
  start: number;
  text: string;
}

/** One engine, as the Workflow uses it. */
export interface Transcriber {
  /** Recorded with each transcript. */
  model: string;
  /** Bytes of MP3 per request. */
  chunkBytes: number;
  /**
   * Transcribes one chunk.
   * @param audio The MP3 bytes.
   * @param previous The last words of the chunk before.
   * @returns Its lines.
   */
  transcribe(audio: Uint8Array, previous?: string): Promise<ChunkLine[]>;
}

/** What Whisper returns that's used here. */
export interface WhisperResult {
  text: string;
  segments?: { start?: number; text?: string }[];
}

/**
 * Whisper through the Workers AI binding. About 87 seconds per request at the
 * Archive's 96 kbps.
 * @param run The binding's `run`, bound.
 * @returns The engine.
 */
export function whisperTranscriber(
  run: (model: string, input: Record<string, unknown>) => Promise<unknown>,
): Transcriber {
  return {
    model: WHISPER_MODEL,
    chunkBytes: 1024 * 1024,
    async transcribe(audio, previous) {
      const result = (await run(WHISPER_MODEL, {
        audio: toBase64(audio),
        language: "en",
        ...(previous ? { initial_prompt: previous } : {}),
      })) as WhisperResult;
      const segments = result.segments ?? [{ start: 0, text: result.text }];
      return segments.map((s) => ({ start: s.start ?? 0, text: s.text ?? "" }));
    },
  };
}

/** A word with its times, in seconds. */
export interface TimedWord {
  word: string;
  start: number;
  end: number;
}

/** Longest line, in words. */
const MAX_LINE_WORDS = 40;

/** A pause this long, in seconds, starts a new line. */
const PAUSE_SECONDS = 1.2;

/**
 * Groups timed words into lines: a new line after a sentence ends, after a
 * long pause, or when a line gets long.
 * @param words The words, in order.
 * @returns The lines, each starting when its first word does.
 */
export function wordsToLines(words: TimedWord[]): ChunkLine[] {
  const lines: ChunkLine[] = [];
  let current: { start: number; words: string[]; end: number } | undefined;
  for (const w of words) {
    const word = w.word.trim();
    if (!word) continue;
    const last = current?.words.at(-1) ?? "";
    const breakHere =
      current &&
      (w.start - current.end >= PAUSE_SECONDS ||
        current.words.length >= MAX_LINE_WORDS ||
        (/[.?!]["')\]]?$/u.test(last) && current.words.length >= 4));
    if (!current || breakHere) {
      if (current) {
        lines.push({ start: current.start, text: current.words.join(" ") });
      }
      current = { start: w.start, words: [], end: w.end };
    }
    current.words.push(word);
    current.end = w.end;
  }
  if (current) {
    lines.push({ start: current.start, text: current.words.join(" ") });
  }
  return lines;
}

/**
 * Cohere Transcribe through Cohere's API. Requests may be up to 25 MB; 8 MB
 * is about 11 minutes at the Archive's 96 kbps, so few sentences are cut.
 * @param apiKey The Cohere API key.
 * @param fetcher Fetch, for tests.
 * @returns The engine.
 */
export function cohereTranscriber(
  apiKey: string,
  fetcher: typeof fetch = fetch,
): Transcriber {
  return {
    model: COHERE_MODEL,
    chunkBytes: 8 * 1024 * 1024,
    async transcribe(audio) {
      const form = new FormData();
      form.set("model", COHERE_MODEL);
      form.set("language", "en");
      form.set("response_format", "verbose_json");
      form.set("timestamp_granularities[]", "word");
      form.set("file", new Blob([audio], { type: "audio/mpeg" }), "chunk.mp3");
      const res = await fetcher(COHERE_URL, {
        method: "POST",
        headers: { authorization: `Bearer ${apiKey}` },
        body: form,
      });
      if (!res.ok) {
        const detail = (await res.text()).slice(0, 300);
        throw new Error(`Cohere answered ${res.status}: ${detail}`);
      }
      const body = (await res.json()) as { text?: string; words?: TimedWord[] };
      if (body.words?.length) return wordsToLines(body.words);
      return [{ start: 0, text: body.text ?? "" }];
    },
  };
}
