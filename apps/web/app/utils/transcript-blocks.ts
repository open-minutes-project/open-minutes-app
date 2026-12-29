/**
 * Lays a transcript out as the page's paragraphs: by speaker, with motions and
 * votes in blocks of their own.
 */

import { markShortReplies } from "./transcript-replies.ts";
import {
  passageTurns,
  rejoinSentences,
  sentenceEnd,
} from "./transcript-turns.ts";
import type { Turn, TurnPassage } from "./transcript-turns.ts";
import { findVotes, voteLines } from "./transcript-votes.ts";
import type { VoteLine } from "./transcript-votes.ts";

/** A paragraph of the transcript page. */
export interface TranscriptBlock {
  /** Who starts talking here; null while the same person goes on. */
  speaker: string | null;
  start: number | null;
  href: string | null;
  text: string;
  /**
   * For a motion and its vote, or an attendance roll call, shown without
   * speakers; `text` is empty.
   */
  vote?: {
    /** Whether it takes attendance rather than votes. */
    rollCall: boolean;
    lines: VoteLine[];
    /** Where stored paragraphs start inside it, so links to them work. */
    starts: number[];
  };
  /** One of several short replies in a row, which take one line each. */
  short?: true;
}

/**
 * The recording at another moment.
 * @param href A paragraph's link into the recording, if any.
 * @param start Milliseconds into the recording.
 * @returns The link with its time changed, or null.
 */
function hrefAt(
  href: string | null | undefined,
  start: number | null,
): string | null {
  if (!href || start === null) return null;
  const url = new URL(href);
  url.searchParams.set("t", `${Math.floor(start / 1000)}s`);
  return url.href;
}

/** A turn, or the part of one inside or outside a vote. */
interface Piece extends Turn {
  /** Which stored paragraph it's in. */
  passage: number;
  /** Whether it starts that paragraph. */
  opens: boolean;
  /** Which vote or roll call it's part of. */
  vote: number | null;
  /** Whether that takes attendance rather than votes. */
  rollCall: boolean;
}

/** How fast people talk at most, in characters a millisecond. */
const TALKING_SPEED = 0.015;

/**
 * Estimates when a place inside a turn is said, never later than it would be
 * at a normal talking speed, so the recording doesn't start past it.
 * @param turn The turn.
 * @param at The place, in characters.
 * @param next When the next turn starts, if known.
 * @returns Milliseconds into the recording, or null if the turn has no time.
 */
function timeWithin(turn: Turn, at: number, next: number | null) {
  if (turn.start === null || at === 0) return turn.start;
  const spoken = at / TALKING_SPEED;
  const share =
    next === null ? spoken : ((next - turn.start) * at) / turn.text.length;
  return Math.round(turn.start + Math.max(0, Math.min(spoken, share)));
}

/**
 * Cuts turns where motions and votes start and end. Only stored speaker labels
 * need it: a transcript without them has none to get wrong.
 * @param turns Every turn, in order, with its paragraph.
 * @returns The pieces, in order, each with its vote if it's part of one.
 */
function cutVotes(turns: (Turn & { passage: number })[]): Piece[] {
  let text = "";
  const offsets = turns.map((turn, i) => {
    if (i > 0) text += turn.speaker === turns[i - 1]!.speaker ? " " : "\n";
    const offset = text.length;
    text += turn.text;
    return offset;
  });
  const votes = findVotes(text);
  return turns.flatMap((turn, i) => {
    const from = offsets[i]!;
    const to = from + turn.text.length;
    const cuts = votes
      .flatMap((v) => [v.start, v.end])
      .filter((at) => at > from && at < to);
    const edges = [from, ...cuts, to];
    const next = turns[i + 1]?.start ?? null;
    return edges.slice(1).flatMap((end, n) => {
      const start = edges[n]!;
      const words = text.slice(start, end).trim();
      if (!words) return [];
      const vote = votes.findIndex((v) => start >= v.start && end <= v.end);
      return {
        speaker: turn.speaker,
        start: timeWithin(turn, start - from, next),
        text: words,
        passage: turn.passage,
        opens: n === 0 && turns[i - 1]?.passage !== turn.passage,
        vote: vote === -1 ? null : vote,
        rollCall: votes[vote]?.rollCall ?? false,
      };
    });
  });
}

/**
 * Lays out the pieces of one vote.
 * @param pieces The vote's pieces, in order.
 * @param passages The transcript's paragraphs.
 * @returns A block without a speaker.
 */
function voteBlock(pieces: Piece[], passages: TurnPassage[]): TranscriptBlock {
  const first = pieces[0]!;
  const passage = passages[first.passage]!;
  const start = first.opens ? passage.start : first.start;
  const text = pieces
    .map((p, i) =>
      i === 0
        ? p.text
        : `${p.speaker === pieces[i - 1]!.speaker ? " " : "\n"}${p.text}`,
    )
    .join("");
  return {
    speaker: null,
    start,
    href: hrefAt(passage.href, start),
    text: "",
    vote: {
      rollCall: first.rollCall,
      lines: voteLines(text, first.rollCall),
      starts: pieces
        .slice(1)
        .filter((p) => p.opens)
        .map((p) => passages[p.passage]!.start),
    },
  };
}

/**
 * Splits a transcript into pieces by speaker and vote.
 * @param passages The transcript's paragraphs, in order.
 * @param pattern The transcript's written labels, from `speakerLabelPattern`.
 * @returns The pieces, in order.
 */
function transcriptPieces(
  passages: TurnPassage[],
  pattern: RegExp | null,
): Piece[] {
  const turns = passages.flatMap((p, passage) =>
    passageTurns(p, pattern).map((turn) => Object.assign(turn, { passage })),
  );
  if (passages.some((p) => p.turns)) {
    rejoinSentences(turns);
    return cutVotes(turns);
  }
  return turns.map((turn, i) =>
    Object.assign(turn, {
      opens: turns[i - 1]?.passage !== turn.passage,
      vote: null,
      rollCall: false,
    }),
  );
}

/**
 * Lays pieces out as the page's paragraphs.
 * @param pieces The pieces, in order.
 * @param passages The transcript's paragraphs.
 * @returns The page's paragraphs.
 */
function layOut(pieces: Piece[], passages: TurnPassage[]): TranscriptBlock[] {
  const blocks: TranscriptBlock[] = [];
  let speaker: string | null = null;
  for (let i = 0; i < pieces.length; i += 1) {
    const piece = pieces[i]!;
    const passage = passages[piece.passage]!;
    if (piece.vote !== null) {
      let end = i + 1;
      while (pieces[end]?.vote === piece.vote) end += 1;
      blocks.push(voteBlock(pieces.slice(i, end), passages));
      i = end - 1;
      continue;
    }
    const last = blocks.at(-1);
    // After a vote, the speaker is named again.
    const same = last !== undefined && !last.vote && piece.speaker === speaker;
    let { text } = piece;
    if (same && !piece.opens) {
      last.text += ` ${text}`;
      continue;
    }
    if (same && speaker !== null && !sentenceEnd.test(last.text)) {
      const rest = /^(.*?[.?!]["'”’)]*)\s+(.+)$/su.exec(text);
      if (rest) {
        last.text += ` ${rest[1]!}`;
        text = rest[2]!;
      }
    }
    // A paragraph's own start, so links to it find it.
    const start = piece.opens ? passage.start : piece.start;
    blocks.push({
      speaker: same ? null : piece.speaker,
      start: start === last?.start ? null : start,
      href: hrefAt(passage.href, start),
      text,
    });
    ({ speaker } = piece);
  }
  return blocks;
}

/**
 * Lays a transcript out by speaker: a paragraph for each turn, naming the
 * speaker only when it changes, and a new paragraph where each stored
 * paragraph starts, so links to those keep working. When one person talks
 * across that point, the paragraph waits for their sentence to end. A motion
 * and its vote become one block without speakers, as does an attendance roll
 * call. Runs of short replies are
 * marked.
 * @param passages The transcript's paragraphs, in order.
 * @param pattern The transcript's written labels, from `speakerLabelPattern`.
 * @returns The page's paragraphs.
 */
export function transcriptBlocks(
  passages: TurnPassage[],
  pattern: RegExp | null,
): TranscriptBlock[] {
  return markShortReplies(
    layOut(transcriptPieces(passages, pattern), passages),
  );
}

/**
 * Lays out some of a transcript's paragraphs, each on its own, as when finding
 * words. Votes are found in the whole transcript, since one can run over
 * several paragraphs.
 * @param passages The transcript's paragraphs, in order.
 * @param pattern The transcript's written labels, from `speakerLabelPattern`.
 * @param wanted The paragraphs to lay out.
 * @returns Their paragraphs, the last of each with that paragraph's start.
 */
export function foundBlocks(
  passages: TurnPassage[],
  pattern: RegExp | null,
  wanted: TurnPassage[],
): (TranscriptBlock & { context?: number })[] {
  const pieces = Map.groupBy(
    transcriptPieces(passages, pattern),
    (p) => p.passage,
  );
  const keep = new Set(wanted);
  return passages.flatMap((passage, i) => {
    if (!keep.has(passage)) return [];
    const own: (TranscriptBlock & { context?: number })[] = layOut(
      pieces.get(i) ?? [],
      passages,
    );
    const last = own.at(-1);
    if (last) last.context = passage.start;
    return own;
  });
}
