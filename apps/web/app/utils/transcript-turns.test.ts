import { describe, expect, test } from "vitest";

import { passageTurns, speakerLabelPattern } from "./transcript-turns.ts";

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
