import { describe, expect, test } from "vitest";

import { findVotes, voteLines } from "./transcript-votes.ts";

/**
 * Finds the votes in some turns.
 * @param turns Each turn's words.
 * @returns Each vote's words, on one line.
 */
function votes(...turns: string[]): string[] {
  const text = turns.join("\n");
  return findVotes(text).map((v) =>
    text.slice(v.start, v.end).replaceAll("\n", " "),
  );
}

describe("findVotes", () => {
  test("runs from the motion to the result", () => {
    expect(
      votes(
        "Seeing none, may I have a motion?",
        "Uh, I, I move we approve it.",
        "Second.",
        "Clerk, please call the poll. Director West.",
        "Aye.",
        "Director Helm.",
        "No.",
        "Motion fails, Mr. Chair. Thank you.",
      ),
    ).toEqual([
      "Uh, I, I move we approve it. Second. Clerk, please call the poll. Director West. Aye. Director Helm. No. Motion fails, Mr. Chair.",
    ]);
  });

  test("finds a voice vote", () => {
    expect(
      votes(
        "It's been moved by Director Lee. All those in favor?",
        "Aye.",
        "Opposed? Motion passes seven to zero. Next.",
      ),
    ).toEqual([
      "It's been moved by Director Lee. All those in favor? Aye. Opposed? Motion passes seven to zero.",
    ]);
  });

  test("ends at the last answer when no result is said", () => {
    expect(
      votes("Please call the roll. Smith?", "Aye.", "Lee?", "Aye.", "Thanks."),
    ).toEqual(["Please call the roll. Smith? Aye. Lee? Aye."]);
  });
});

describe("findVotes, around other talk", () => {
  test("leaves a long discussion before the vote with its speakers", () => {
    const speech = "I have a long story about this road. ".repeat(12).trim();
    expect(
      votes(
        "I move to approve it.",
        speech,
        "Please call the roll. Smith?",
        "Aye.",
        "Lee?",
        "Aye.",
      ),
    ).toEqual(["Please call the roll. Smith? Aye. Lee? Aye."]);
  });

  test("isn't fooled by talk of motions", () => {
    expect(
      votes(
        "I move on to the levy, which passed. We are all in favor of roads.",
        "Did you take a vote?",
        "Yes.",
      ),
    ).toEqual([]);
  });
});

/**
 * Finds the attendance roll calls in some turns.
 * @param turns Each turn's words.
 * @returns Each roll call's words, with a new line at each turn.
 */
function rollCalls(...turns: string[]): string[] {
  const text = turns.join("\n");
  return findVotes(text)
    .filter((v) => v.rollCall)
    .map((v) => text.slice(v.start, v.end));
}

describe("findVotes, for attendance", () => {
  test("runs from the first name to the last answer", () => {
    expect(
      rollCalls(
        "Please call the roll.",
        "Yes, thank you, Chair. Commissioner West is out of the office today. Roll call. Commissioner Savas.",
        "Present.",
        "Is Commissioner Helm here?",
        "Here, good morning.",
        "Chair Roberts.",
        "Here. Thank you, Gary. Nice to have you here.",
      ),
    ).toEqual([
      "Commissioner Savas.\nPresent.\nIs Commissioner Helm here?\nHere, good morning.\nChair Roberts.\nHere.",
    ]);
  });

  test("allows for missed, online and odd answers", () => {
    const roll = [
      "Good morning, Clark. Zimmerman, absent. Green?",
      "Aye.",
      "Rivera?",
      "I think she's online.",
      "Smith, here, Canal,",
      "here virtually. Ryan?",
      "I'm here.",
    ];
    expect(rollCalls("Can we please call the roll?", ...roll)).toEqual([
      roll.join("\n"),
    ]);
  });
});

describe("findVotes, telling votes from attendance", () => {
  test("doesn't take a vote with absences for attendance", () => {
    const turns = [
      "Please call the roll. Smith?",
      "Aye.",
      "Lee? Absent. West? Absent. Helm?",
      "Aye.",
    ];
    expect(rollCalls(...turns)).toEqual([]);
    expect(votes(...turns)).toEqual([turns.join(" ")]);
  });
});

describe("voteLines", () => {
  test("puts attendance beside each name", () => {
    expect(voteLines("Smith?\nHere.\nLee.\nI'm here.", true)).toEqual([
      {
        calls: [
          { name: "Smith?", answer: "Here." },
          { name: "Lee.", answer: "I'm here." },
        ],
      },
    ]);
  });

  test("puts each answer beside its name, however the labels cut them", () => {
    expect(
      voteLines(
        "Savas, aye. Commissioner\nHelm?\nAye.\nZimmerman absent. I\nbelieve that's all.",
      ),
    ).toEqual([
      {
        calls: [
          { name: "Savas", answer: "aye." },
          { name: "Commissioner Helm?", answer: "Aye." },
          { name: "Zimmerman", answer: "absent." },
        ],
      },
      { text: "I believe that's all." },
    ]);
  });
});
