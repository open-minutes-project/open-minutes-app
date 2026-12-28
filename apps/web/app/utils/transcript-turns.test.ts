import { describe, expect, test } from "vitest";

import {
  passageTurns,
  speakerLabelPattern,
  transcriptBlocks,
} from "./transcript-turns.ts";

test("says when a stored turn's speaker isn't known", () => {
  const passage = {
    start: 0,
    text: "Aye.",
    turns: [{ speaker: null, start: 0, text: "Aye." }],
  };
  expect(passageTurns(passage, null)).toEqual([
    { speaker: "Unknown speaker", start: 0, text: "Aye." },
  ]);
});

describe("passageTurns", () => {
  test("names stored speakers by number", () => {
    const passage = {
      start: 0,
      text: "Call the roll. Here.",
      turns: [
        { speaker: 1, start: 0, text: "Call the roll." },
        { speaker: 2, start: 2000, text: "Here." },
      ],
    };
    expect(passageTurns(passage, speakerLabelPattern([passage]))).toEqual([
      { speaker: "Speaker 1", start: 0, text: "Call the roll." },
      { speaker: "Speaker 2", start: 2000, text: "Here." },
    ]);
  });

  test("splits at labels written into the text when they recur", () => {
    const passages = [
      { start: 0, text: "Chair: Welcome. Clerk: Thank you. Clerk: Present." },
      {
        start: 60_000,
        text: "Chair: Item two. Clerk: Yes. Chair: Note: a colon.",
      },
    ];
    const pattern = speakerLabelPattern(passages);
    expect(passageTurns(passages[0]!, pattern)).toEqual([
      { speaker: "Chair", start: 0, text: "Welcome." },
      { speaker: "Clerk", start: null, text: "Thank you. Present." },
    ]);
    // "Note" appears once, so it isn't taken for a speaker.
    expect(passageTurns(passages[1]!, pattern).at(-1)).toEqual({
      speaker: "Chair",
      start: null,
      text: "Note: a colon.",
    });
  });

  test("leaves text without labels as one turn", () => {
    expect(passageTurns({ start: 0, text: "Just words." }, null)).toEqual([
      { speaker: null, start: 0, text: "Just words." },
    ]);
  });
});

/**
 * A stored paragraph with labeled turns.
 * @param start Milliseconds into the recording.
 * @param turns Each turn's speaker number, start and words.
 * @returns The paragraph, linked to a video.
 */
function labeled(start: number, ...turns: [number, number, string][]) {
  return {
    start,
    text: turns.map(([, , text]) => text).join(" "),
    href: `https://www.youtube.com/watch?v=abc&t=${start / 1000}s`,
    turns: turns.map(([speaker, at, text]) => ({ speaker, start: at, text })),
  };
}

/**
 * Who says what, for comparing.
 * @param passages Stored paragraphs.
 * @returns Each block's speaker and words.
 */
function said(...passages: ReturnType<typeof labeled>[]) {
  return transcriptBlocks(passages, null).map((b) => [b.speaker, b.text]);
}

describe("transcriptBlocks", () => {
  test("names a speaker once, across stored paragraphs, linking each time", () => {
    const blocks = transcriptBlocks(
      [
        labeled(0, [1, 0, "Welcome."], [2, 8000, "Thank you. The item is"]),
        labeled(65_000, [2, 65_000, "a grant. It lasts a year."]),
      ],
      null,
    );
    expect(blocks).toEqual([
      {
        speaker: "Speaker 1",
        start: 0,
        href: "https://www.youtube.com/watch?v=abc&t=0s",
        text: "Welcome.",
      },
      {
        speaker: "Speaker 2",
        start: 8000,
        href: "https://www.youtube.com/watch?v=abc&t=8s",
        text: "Thank you. The item is a grant.",
      },
      {
        speaker: null,
        start: 65_000,
        href: "https://www.youtube.com/watch?v=abc&t=65s",
        text: "It lasts a year.",
      },
    ]);
  });

  test("keeps one paragraph per stored one without labels", () => {
    expect(
      transcriptBlocks(
        [
          { start: 0, text: "one long" },
          { start: 60_000, text: "sentence. And more." },
        ],
        null,
      ),
    ).toEqual([
      { speaker: null, start: 0, href: null, text: "one long" },
      { speaker: null, start: 60_000, href: null, text: "sentence. And more." },
    ]);
  });
});

describe("sentences cut by a speaker label", () => {
  test("gives a stray word back to the speaker of its sentence", () => {
    expect(
      said(
        labeled(
          0,
          [2, 0, "What is next? Thank"],
          [3, 1000, "you, Chair. Two hearings."],
          [2, 2000, "Clerk, please call the"],
          [4, 3000, "poll? Commissioner Savas."],
        ),
      ),
    ).toEqual([
      ["Speaker 2", "What is next?"],
      ["Speaker 3", "Thank you, Chair. Two hearings."],
      ["Speaker 2", "Clerk, please call the poll?"],
      ["Speaker 4", "Commissioner Savas."],
    ]);
  });

  test("joins a word or two inside someone's unfinished sentence", () => {
    expect(
      said(
        labeled(
          0,
          [1, 0, "Just real"],
          [7, 500, "quick,"],
          [1, 900, "was it a failure?"],
        ),
      ),
    ).toEqual([["Speaker 1", "Just real quick, was it a failure?"]]);
  });

  test("leaves votes and short replies under their own label", () => {
    const turns: [number, number, string][] = [
      [4, 0, "Commissioner Helm"],
      [1, 1000, "aye"],
      [4, 2000, "Commissioner Savas."],
      [6, 3000, "Aye."],
    ];
    expect(said(labeled(0, ...turns))).toEqual(
      turns.map(([speaker, , text]) => [`Speaker ${speaker}`, text]),
    );
  });
});
