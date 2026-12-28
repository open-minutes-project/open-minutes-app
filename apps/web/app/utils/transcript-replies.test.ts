import { describe, expect, test } from "vitest";

import { foundBlocks, transcriptBlocks } from "./transcript-blocks.ts";

/**
 * A transcript with one turn every second, in one stored paragraph.
 * @param turns Each turn's speaker number and words.
 * @returns The stored paragraphs.
 */
function talk(...turns: [number, string][]) {
  return [
    {
      start: 0,
      text: turns.map(([, text]) => text).join(" "),
      href: null,
      turns: turns.map(([speaker, text], i) => ({
        speaker,
        start: i * 1000,
        text,
      })),
    },
  ];
}

/**
 * Which words are marked as short replies.
 * @param turns Each turn's speaker number and words.
 * @returns The marked paragraphs' words.
 */
function short(...turns: [number, string][]): string[] {
  return transcriptBlocks(talk(...turns), null)
    .filter((b) => b.short)
    .map((b) => b.text);
}

const opening: [number, string] = [1, "Would the clerk please call the roll?"];

describe("short replies", () => {
  test("marks three or more in a row, whoever speaks", () => {
    const replies: [number, string][] = [
      [2, "Baker?"],
      [3, "Here."],
      [2, "Zimmerman? Absent. Is Clark here?"],
    ];
    expect(short(opening, ...replies, opening)).toEqual(
      replies.map(([, text]) => text),
    );
  });

  test("leaves two in a row, and longer ones, as they are", () => {
    expect(short(opening, [2, "Baker?"], [3, "Here."], opening)).toEqual([]);
    expect(
      short(
        [2, "Baker?"],
        [3, "I am here this morning, thanks."],
        [2, "Clark?"],
        [4, "Here."],
      ),
    ).toEqual([]);
  });

  test("keeps every paragraph's start, so links still land", () => {
    const passages = talk([2, "Baker?"], [3, "Here."], [2, "Clark?"]);
    expect(transcriptBlocks(passages, null).map((b) => b.start)).toEqual([
      0, 1000, 2000,
    ]);
  });

  test("marks none without speakers, or among found paragraphs", () => {
    const plain = ["Yes.", "No.", "Yes."].map((text, i) => ({
      start: i * 1000,
      text,
      href: null,
    }));
    expect(transcriptBlocks(plain, null).some((b) => b.short)).toBe(false);
    const passages = talk([2, "Baker?"], [3, "Here."], [2, "Clark?"]);
    expect(foundBlocks(passages, null, passages).some((b) => b.short)).toBe(
      false,
    );
  });
});
