import { describe, expect, test } from "vitest";

import { passageTurns, speakerLabelPattern } from "./transcript-turns.ts";

describe("passageTurns", () => {
  test("names stored speakers by number", () => {
    const passage = {
      text: "Call the roll. Here.",
      turns: [
        { speaker: 1, text: "Call the roll." },
        { speaker: 2, text: "Here." },
      ],
    };
    expect(passageTurns(passage, speakerLabelPattern([passage]))).toEqual([
      { speaker: "Speaker 1", text: "Call the roll." },
      { speaker: "Speaker 2", text: "Here." },
    ]);
  });

  test("splits at labels written into the text when they recur", () => {
    const passages = [
      { text: "Chair: Welcome. Clerk: Thank you. Clerk: Present." },
      { text: "Chair: Item two. Clerk: Yes. Chair: Note: a colon." },
    ];
    const pattern = speakerLabelPattern(passages);
    expect(passageTurns(passages[0]!, pattern)).toEqual([
      { speaker: "Chair", text: "Welcome." },
      { speaker: "Clerk", text: "Thank you. Present." },
    ]);
    // "Note" appears once, so it isn't taken for a speaker.
    expect(passageTurns(passages[1]!, pattern).at(-1)).toEqual({
      speaker: "Chair",
      text: "Note: a colon.",
    });
  });

  test("leaves text without labels as one turn", () => {
    expect(passageTurns({ text: "Just words." }, null)).toEqual([
      { speaker: null, text: "Just words." },
    ]);
  });
});
