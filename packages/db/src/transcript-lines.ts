/**
 * A transcript's lines: their stored form in `transcript.segments`, with an
 * optional speaker number, and the paragraphs a meeting's page shows.
 */

/** One caption line. */
export interface TranscriptSegment {
  /** Milliseconds from the start of the recording. */
  start: number;
  text: string;
  /**
   * Who is talking, numbered 1, 2, … in order of first speech within the
   * recording, when a diarizer labeled speakers. Kept out of the text so it
   * isn't searched.
   */
  speaker?: number;
}

/** A stored line: `[startMs, text]`, or `[startMs, text, speaker]`. */
type StoredSegment = [number, string] | [number, string, number];

/**
 * Turns lines into their stored form.
 * @param segments The lines.
 * @returns JSON for `transcript.segments`.
 */
export function storeSegments(segments: TranscriptSegment[]): string {
  return JSON.stringify(
    segments.map((s): StoredSegment =>
      s.speaker === undefined
        ? [s.start, s.text]
        : [s.start, s.text, s.speaker],
    ),
  );
}

/**
 * Reads lines back from their stored form.
 * @param json `transcript.segments`.
 * @returns The lines, with speakers where stored.
 */
export function readSegments(json: string): TranscriptSegment[] {
  return (JSON.parse(json) as StoredSegment[]).map(([start, text, speaker]) =>
    typeof speaker === "number" ? { start, text, speaker } : { start, text },
  );
}

/** One speaker's words within a passage. */
export interface SpeakerTurn {
  /** The speaker's number in the recording; null when it isn't known. */
  speaker: number | null;
  /** Milliseconds from the start of the recording, from the first line. */
  start: number;
  text: string;
}

/** A stretch of a transcript, shown as one paragraph. */
export interface TranscriptPassage {
  /** Milliseconds from the start of the recording. */
  start: number;
  text: string;
  /**
   * The passage split by speaker, consecutive lines of one speaker joined;
   * only for a transcript with speaker labels.
   */
  turns?: SpeakerTurn[];
}

/** Seconds of speech per paragraph on the transcript page. */
const PASSAGE_SECONDS = 60;

/**
 * Keep complete paragraphs that overlap the requested recording interval.
 * Only start times are recorded, so use the same minute buckets as toPassages.
 * @param passages The transcript in default paragraphs.
 * @param start Inclusive start in milliseconds.
 * @param end Exclusive end in milliseconds.
 * @returns Citable paragraphs with their original anchors and speaker turns.
 */
export function passagesInRange(
  passages: TranscriptPassage[],
  start: number,
  end: number,
) {
  return passages.filter(
    (p) => p.start < end && p.start + PASSAGE_SECONDS * 1000 > start,
  );
}

/**
 * Joins caption lines into paragraphs of about a minute each, keeping who
 * said what when the lines have speakers.
 * @param segments The lines, in order.
 * @param seconds Target length of a paragraph.
 * @returns The paragraphs, each starting where its first line starts.
 */
export function toPassages(
  segments: TranscriptSegment[],
  seconds = PASSAGE_SECONDS,
): TranscriptPassage[] {
  const labeled = segments.some((s) => s.speaker !== undefined);
  const passages: TranscriptPassage[] = [];
  let current: { start: number; lines: TranscriptSegment[] } | null = null;
  const finish = (passage: { start: number; lines: TranscriptSegment[] }) => {
    const out: TranscriptPassage = {
      start: passage.start,
      text: passage.lines.map((l) => l.text).join(" "),
    };
    if (labeled) {
      const turns: SpeakerTurn[] = [];
      for (const line of passage.lines) {
        const last = turns.at(-1);
        // A line without a speaker, such as a vote the diarizer couldn't
        // place, stands apart: joining it would credit it to someone.
        const speaker = line.speaker ?? null;
        if (last?.speaker === speaker) last.text += ` ${line.text}`;
        else turns.push({ speaker, start: line.start, text: line.text });
      }
      out.turns = turns;
    }
    passages.push(out);
  };
  for (const segment of segments) {
    if (!current || segment.start - current.start >= seconds * 1000) {
      if (current) finish(current);
      current = { start: segment.start, lines: [] };
    }
    current.lines.push(segment);
  }
  if (current) finish(current);
  return passages;
}
