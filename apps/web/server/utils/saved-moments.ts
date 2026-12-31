/**
 * Finds saved moments in transcripts as they are now. Nothing about a moment's
 * words is stored, so corrections and removed names apply here too.
 */
import {
  getMeetingTranscripts,
  type Db,
  type MeetingTranscript,
  type Moment,
  type SpeakerLabel,
} from "@pma/db";

import {
  transcriptBlocks,
  type TranscriptBlock,
} from "../../app/utils/transcript-blocks";
import { speakerLabelPattern } from "../../app/utils/transcript-turns";

/** Most characters of a moment's words to show. */
const WORDS = 160;

/** Transcripts read at once. A long one takes megabytes while it's read. */
const AT_ONCE = 5;

/** The paragraph a moment is at now. */
export interface FoundMoment {
  /** The paragraph's start, in ms: the saved time, or the next after it. */
  start: number;
  /** Who is talking, as the transcript labels them. */
  speaker: string | null;
  /** Who that is, where it's known. */
  person: SpeakerLabel | null;
  /** The paragraph's first words. */
  words: string;
}

/** A paragraph and who is talking in it. */
interface Paragraph extends TranscriptBlock {
  /** Times that links to it can name. */
  starts: number[];
}

/**
 * Lays a transcript out as its page does, naming who talks in every paragraph
 * and not only where that changes.
 * @param passages The transcript's stored paragraphs.
 * @returns The page's paragraphs that have a time.
 */
function paragraphs(passages: MeetingTranscript["passages"]): Paragraph[] {
  let speaker: string | null = null;
  return transcriptBlocks(passages, speakerLabelPattern(passages)).flatMap(
    (block) => {
      speaker = block.vote ? null : (block.speaker ?? speaker);
      if (block.start === null) return [];
      const starts = [block.start, ...(block.vote?.starts ?? [])];
      return [Object.assign(block, { speaker, starts })];
    },
  );
}

/**
 * A paragraph's first words.
 * @param block The paragraph.
 * @returns Them, with an ellipsis where they were cut.
 */
function firstWords(block: TranscriptBlock): string {
  const text = block.vote
    ? block.vote.lines
        .map((line) =>
          "text" in line
            ? line.text
            : line.calls.map((c) => `${c.name} ${c.answer}`).join(" "),
        )
        .join(" ")
    : block.text;
  return text.length <= WORDS
    ? text
    : `${text.slice(0, WORDS).replace(/\s\S*$/u, "")}…`;
}

/**
 * Finds moments in one transcript: each at the first paragraph at or after
 * its time, since a redone transcript starts its paragraphs elsewhere.
 * @param transcript The transcript.
 * @param starts The saved times, in ms.
 * @returns By saved time; without those past the transcript's end.
 */
export function findMoments(
  transcript: Pick<MeetingTranscript, "passages" | "speakers">,
  starts: number[],
): Map<number, FoundMoment> {
  const all = paragraphs(transcript.passages);
  const people = new Map(
    transcript.speakers.map((s) => [`Speaker ${s.speaker}`, s]),
  );
  const found = new Map<number, FoundMoment>();
  for (const saved of starts) {
    const block = all.find((p) => p.starts.some((s) => s >= saved));
    if (!block) continue;
    found.set(saved, {
      start: block.starts.find((s) => s >= saved)!,
      speaker: block.speaker,
      person: people.get(block.speaker ?? "") ?? null,
      words: firstWords(block),
    });
  }
  return found;
}

/**
 * Finds a page of saved moments, a few transcripts at a time.
 * @param db The database.
 * @param groups Meetings and the moments saved in each.
 * @returns By transcript, then by saved time; without those that are gone.
 */
export async function findSavedMoments(
  db: Db,
  groups: { meetingId: string; moments: Moment[] }[],
): Promise<Map<string, Map<number, FoundMoment>>> {
  const wanted = groups.flatMap(({ meetingId, moments }) =>
    [...Map.groupBy(moments, (m) => m.artifactId)].map(([artifactId, own]) => ({
      meetingId,
      artifactId,
      starts: own.map((m) => m.start),
    })),
  );
  const found = new Map<string, Map<number, FoundMoment>>();
  for (let i = 0; i < wanted.length; i += AT_ONCE) {
    // oxlint-disable-next-line no-await-in-loop -- a few at a time, on purpose
    await Promise.all(
      wanted
        .slice(i, i + AT_ONCE)
        .map(async ({ meetingId, artifactId, starts }) => {
          const [transcript] = await getMeetingTranscripts(
            db,
            meetingId,
            artifactId,
          );
          if (transcript)
            found.set(artifactId, findMoments(transcript, starts));
        }),
    );
  }
  return found;
}
