import { describe, expect, test } from "vitest";

import { foundBlocks, transcriptBlocks } from "./transcript-blocks.ts";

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

/** A meeting with a vote that runs into its second paragraph. */
const meeting = [
  labeled(
    0,
    [1, 0, "Seeing none, may I have a motion?"],
    [2, 3000, "I move to approve the consent agenda."],
    [1, 6000, "Second. It's been moved and seconded. Clerk, call the poll."],
  ),
  labeled(
    60_000,
    [3, 60_000, "Commissioner Savas?"],
    [1, 61_000, "Aye."],
    [3, 62_000, "Chair Roberts? Aye. Motion passes 2-0. Next is item two."],
  ),
];

describe("motions and votes", () => {
  test("go in one block without speakers, who are named again after", () => {
    const blocks = transcriptBlocks(meeting, null);
    expect(blocks.map((b) => [b.speaker, b.text])).toEqual([
      ["Speaker 1", "Seeing none, may I have a motion?"],
      [null, ""],
      ["Speaker 3", "Next is item two."],
    ]);
    expect(blocks[1]).toMatchObject({
      start: 3000,
      href: "https://www.youtube.com/watch?v=abc&t=3s",
      vote: {
        rollCall: false,
        lines: [
          { text: "I move to approve the consent agenda." },
          {
            text: "Second. It's been moved and seconded. Clerk, call the poll.",
          },
          {
            calls: [
              { name: "Commissioner Savas?", answer: "Aye." },
              { name: "Chair Roberts?", answer: "Aye." },
            ],
          },
          { text: "Motion passes 2-0." },
        ],
        // Links to the paragraph that starts inside the vote still work.
        starts: [60_000],
      },
    });
  });

  test("stay unlabeled when only part of a vote is found", () => {
    const [vote, after] = foundBlocks(meeting, null, [meeting[1]!]);
    expect(vote?.vote?.lines).toHaveLength(2);
    expect(vote?.start).toBe(60_000);
    expect(after).toMatchObject({ speaker: "Speaker 3", context: 60_000 });
  });

  test("aren't looked for without stored labels", () => {
    const [block] = transcriptBlocks(
      [{ start: 0, text: "I move it. All in favor? Aye. Motion passes." }],
      null,
    );
    expect(block?.vote).toBeUndefined();
  });
});

describe("attendance roll calls", () => {
  test("leave attendance unlabeled too, but not who asks for it", () => {
    const blocks = transcriptBlocks(
      [
        labeled(
          0,
          [1, 0, "Diego, please call the roll."],
          [2, 2000, "Green?"],
          [1, 3000, "Here."],
          [2, 4000, "Rivera?"],
          [1, 5000, "Present. Now to item one."],
        ),
      ],
      null,
    );
    expect(blocks.map((b) => [b.speaker, b.text])).toEqual([
      ["Speaker 1", "Diego, please call the roll."],
      [null, ""],
      ["Speaker 1", "Now to item one."],
    ]);
    expect(blocks[1]?.vote).toMatchObject({
      rollCall: true,
      lines: [
        {
          calls: [
            { name: "Green?", answer: "Here." },
            { name: "Rivera?", answer: "Present." },
          ],
        },
      ],
    });
  });
});
