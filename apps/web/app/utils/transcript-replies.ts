/**
 * Finds runs of short replies in a transcript, such as answers to a question.
 */

import type { TranscriptBlock } from "./transcript-blocks.ts";

/** The most words in a short reply, and how many in a row take one line. */
const SHORT_WORDS = 5;
const SHORT_RUN = 3;

/**
 * Groups paragraphs into turns, each from one naming of a speaker to the next.
 * @param blocks The page's paragraphs.
 * @returns Every turn. Votes, and words before any name, are never short.
 */
function shortTurns(
  blocks: TranscriptBlock[],
): { blocks: TranscriptBlock[]; short: boolean }[] {
  const turns: TranscriptBlock[][] = [];
  for (const block of blocks) {
    if (block.speaker !== null || block.vote || turns.length === 0) {
      turns.push([block]);
    } else {
      turns.at(-1)!.push(block);
    }
  }
  return turns.map((turn) => {
    const words = turn.flatMap((b) => b.text.split(/\s+/u).filter(Boolean));
    return {
      blocks: turn,
      short: turn[0]!.speaker !== null && words.length <= SHORT_WORDS,
    };
  });
}

/**
 * Marks runs of short replies, such as answers to a question, so the page can give each
 * one line. Every paragraph stays, so links to them keep working.
 * @param blocks The page's paragraphs, changed in place.
 * @returns The same paragraphs.
 */
export function markShortReplies(blocks: TranscriptBlock[]): TranscriptBlock[] {
  const turns = shortTurns(blocks);
  let from = 0;
  for (let i = 0; i <= turns.length; i += 1) {
    if (turns[i]?.short) continue;
    if (i - from >= SHORT_RUN) {
      for (const turn of turns.slice(from, i)) {
        for (const block of turn.blocks) block.short = true;
      }
    }
    from = i + 1;
  }
  return blocks;
}
