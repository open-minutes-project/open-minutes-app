/**
 * A transcript's speakers laid out for someone to name: what each said, who
 * they may be, and what has been decided.
 */
import type { Db } from "./index.ts";
import { listSpeakerCandidates } from "./speaker-candidates.ts";
import type { SpeakerCandidate } from "./speaker-mentions.ts";
import { readSegments, type TranscriptSegment } from "./transcript-lines.ts";
import {
  listConfirmed,
  suggestRest,
  type ConfirmedSpeaker,
  type SpeakerChoice,
} from "./transcript-speakers.ts";

/** Something a speaker said, to recognize them by. */
export interface SpeakerQuote {
  /** Milliseconds from the start of the recording. */
  start: number;
  /** The end of what was said just before, by someone else. */
  before: string | null;
  text: string;
}

/** Everything needed to say who a transcript's speakers are. */
export interface SpeakerSheet {
  artifactId: string;
  versionId: string;
  meetingId: string;
  youtubeId: string | null;
  people: SpeakerCandidate[];
  /** Most words first. */
  speakers: {
    speaker: number;
    words: number;
    quotes: SpeakerQuote[];
    current: SpeakerChoice | null;
    /** Who software thinks it is, and whether that needs no checking. */
    likely: (SpeakerCandidate & { sure: boolean }) | null;
  }[];
}

/** How many of a speaker's remarks to show, and how much of each. */
const QUOTES = 3;
const QUOTE_LENGTH = 220;
const BEFORE_LENGTH = 90;

/**
 * Cuts text at a word.
 * @param text The text.
 * @param length The most characters to keep.
 * @param end Whether to keep the end instead of the start.
 * @returns The text, with an ellipsis where it was cut.
 */
function shorten(text: string, length: number, end = false): string {
  if (text.length <= length) return text;
  return end
    ? `…${text.slice(-length).replace(/^\S*\s/u, "")}`
    : `${text.slice(0, length).replace(/\s\S*$/u, "")}…`;
}

/**
 * Gathers each speaker's words and longest remarks.
 * @param segments The transcript's lines.
 * @returns The speakers, most words first.
 */
function summarize(
  segments: TranscriptSegment[],
): { speaker: number; words: number; quotes: SpeakerQuote[] }[] {
  const turns: { speaker: number | null; start: number; text: string }[] = [];
  for (const { start, text, speaker = null } of segments) {
    const last = turns.at(-1);
    if (last && last.speaker === speaker) last.text += ` ${text}`;
    else turns.push({ speaker, start, text });
  }
  const own = Map.groupBy(turns.entries(), ([, t]) => t.speaker);
  return [...own]
    .flatMap(([speaker, said]) => {
      if (speaker === null) return [];
      return {
        speaker,
        words: said.reduce((n, [, t]) => n + t.text.split(/\s+/u).length, 0),
        quotes: said
          .toSorted(([, a], [, b]) => b.text.length - a.text.length)
          .slice(0, QUOTES)
          .toSorted(([a], [b]) => a - b)
          .map(([i, t]) => ({
            start: t.start,
            before: i ? shorten(turns[i - 1]!.text, BEFORE_LENGTH, true) : null,
            text: shorten(t.text, QUOTE_LENGTH),
          })),
      };
    })
    .toSorted((a, b) => b.words - a.words || a.speaker - b.speaker);
}

/**
 * Loads a transcript's speakers for someone to name.
 * @param db The database.
 * @param artifactId The transcript artifact.
 * @returns The sheet, or undefined when there's no such transcript or it has
 *   no speaker labels.
 */
export async function getSpeakerSheet(
  db: Db,
  artifactId: string,
): Promise<SpeakerSheet | undefined> {
  const row = await db
    .selectFrom("transcript as t")
    .innerJoin("artifact as a", "a.id", "t.artifact_id")
    .select((eb) => [
      "t.artifact_version_id as versionId",
      "t.segments",
      "a.meeting_id as meetingId",
      eb
        .fn<string | null>("json_extract", ["a.extras", eb.val("$.youtubeId")])
        .as("youtubeId"),
    ])
    .where("t.artifact_id", "=", artifactId)
    .executeTakeFirst();
  if (!row) return undefined;
  const segments = readSegments(row.segments);
  const speakers = summarize(segments);
  if (speakers.length === 0) return undefined;
  const [people, confirmed] = await Promise.all([
    listSpeakerCandidates(db, row.meetingId),
    listConfirmed(db, row.versionId),
  ]);
  const likely = suggestRest(segments, people, confirmed);
  return {
    artifactId,
    versionId: row.versionId,
    meetingId: row.meetingId,
    youtubeId: row.youtubeId,
    people,
    speakers: speakers.map((s) => {
      const current = confirmed.find((c) => c.speaker === s.speaker);
      const suggested = likely.find((l) => l.speaker === s.speaker);
      return Object.assign(s, {
        current: current ? withoutNumber(current) : null,
        likely: suggested
          ? {
              personId: suggested.personId,
              name: suggested.name,
              role: suggested.role,
              sure: suggested.sure,
            }
          : null,
      });
    }),
  };
}

/**
 * Drops the speaker number, leaving the choice.
 * @param confirmed A decided speaker.
 * @returns What was decided.
 */
function withoutNumber(confirmed: ConfirmedSpeaker): SpeakerChoice {
  if (confirmed.kind !== "named") return { kind: confirmed.kind };
  const { kind, personId, name, role } = confirmed;
  return { kind, personId, name, role };
}
