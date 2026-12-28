// cspell:ignore Hadded Haddads Kanal Koyama Koyamalain Sameer
import { describe, expect, test } from "vitest";

import { suggestSpeakers } from "./speaker-suggest.ts";

const people = [
  { personId: null, name: "Rosa Delgado", role: "Chair" },
  { personId: null, name: "Omar Haddad", role: "Commissioner" },
  { personId: null, name: "June Whitlock", role: "Commissioner" },
];
const speech =
  "I have read the staff report twice and I still have a question about the cost of the bridge.";

/**
 * Suggests names for a short made-up meeting.
 * @param lines Each speaker and their words.
 * @param roster Who may be speaking.
 * @returns Names by speaker number.
 */
function suggest(lines: [number, string][], roster = people) {
  const segments = lines.map(([speaker, text], i) => ({
    start: i * 1000,
    speaker,
    text,
  }));
  return Object.fromEntries(
    suggestSpeakers(segments, roster).map((s) => [s.speaker, s.name]),
  );
}

describe("suggestSpeakers", () => {
  test("names whoever is given the floor and thanked after", () => {
    expect(
      suggest([
        [1, "Any questions? Commissioner Haddad, go ahead."],
        [2, speech],
        [1, "Thank you, Commissioner Haddad."],
      ]),
    ).toEqual({ 2: "Omar Haddad" });
  });

  test("reads names a letter off, as speech recognition writes them", () => {
    expect(
      suggest([
        [1, "Commissioner Hadded."],
        [2, speech],
        [1, "Thanks, Commissioner Haddads. Next item."],
      ]),
    ).toEqual({ 2: "Omar Haddad" });
  });

  test("doesn't trust one cue alone", () => {
    expect(
      suggest([
        [1, "Commissioner Haddad."],
        [2, speech],
      ]),
    ).toEqual({});
    expect(
      suggest([
        [1, "I will now call this meeting to order."],
        [2, speech],
      ]),
    ).toEqual({});
  });
});

describe("suggestSpeakers weighs", () => {
  test("doesn't trust roll-call answers", () => {
    expect(
      suggest([
        [1, "Commissioner Haddad?"],
        [2, "Aye."],
        [1, "Commissioner Whitlock?"],
        [3, "Aye."],
        [1, "Commissioner Haddad?"],
        [2, "Aye."],
        [1, "Commissioner Whitlock?"],
        [3, "Aye."],
      ]),
    ).toEqual({});
  });

  test("names the chair who opens the meeting and is thanked", () => {
    expect(
      suggest([
        [1, "Good morning. I will now call to order the board's meeting, all."],
        [1, "Would the administrator please start with the roll call for us?"],
        [2, "Yes, thank you, Chair Delgado. All members are here today."],
      ]),
    ).toEqual({ 1: "Rosa Delgado" });
  });

  test("credits a motion the chair repeats", () => {
    expect(
      suggest([
        [2, "I move we approve the consent agenda."],
        [3, "Second."],
        [
          1,
          "Commissioner Whitlock has moved to approve it. It's been seconded by Commissioner Haddad.",
        ],
        [1, "Commissioner Whitlock."],
        [2, speech],
      ]),
    ).toEqual({ 2: "June Whitlock" });
  });
});

describe("suggestSpeakers holds back", () => {
  test("a name at the end of thanks doesn't name the next speaker", () => {
    const next: [number, string][] = [
      [1, "Okay, that was helpful. Thank you, Commissioner Haddad."],
      [4, speech],
    ];
    expect(suggest([...next, ...next, ...next])).toEqual({});
  });

  test("suggests nobody when the cues disagree", () => {
    expect(
      suggest([
        [1, "Commissioner Haddad."],
        [2, speech],
        [1, "Thank you, Commissioner Haddad. Commissioner Whitlock."],
        [2, speech],
        [1, "Thank you, Commissioner Whitlock."],
      ]),
    ).toEqual({});
  });

  test("never names a member of the public", () => {
    expect(
      suggest([
        [1, "Our next speaker is Priya Raman. You have three minutes."],
        [5, `My name is Priya Raman. ${speech}`],
        [1, "Thank you, Ms. Raman."],
      ]),
    ).toEqual({});
  });

  test("doesn't choose between people who share a surname", () => {
    const roster = [
      ...people,
      { personId: null, name: "Sara Haddad", role: "Director" },
    ];
    expect(
      suggest(
        [
          [1, "Commissioner Haddad, go ahead."],
          [2, speech],
          [1, "Thank you, Commissioner Haddad."],
        ],
        roster,
      ),
    ).toEqual({});
  });
});

describe("suggestSpeakers is sure", () => {
  const listed = people.map((p) => Object.assign({ listed: true }, p));
  const asked = [
    { start: 0, text: "Commissioner Haddad.", speaker: 1 },
    { start: 1, text: speech, speaker: 2 },
  ];

  test("only when the meeting's documents name them too", () => {
    const segments = [...asked, ...asked];
    expect(suggestSpeakers(segments, listed)).toMatchObject([
      { speaker: 2, name: "Omar Haddad", sure: true },
    ]);
    expect(suggestSpeakers(segments, people)).toMatchObject([
      { speaker: 2, name: "Omar Haddad", sure: false },
    ]);
  });

  test("of whoever the minutes say ran the meeting", () => {
    const chair = { ...listed[2]!, presided: true };
    expect(
      suggestSpeakers(
        [{ start: 0, text: "I call this meeting to order.", speaker: 7 }],
        [listed[0]!, listed[1]!, chair],
      ),
    ).toMatchObject([{ speaker: 7, name: "June Whitlock", sure: true }]);
  });
});

describe("suggestSpeakers allows for spelling", () => {
  test("of names speech recognition doesn't know", () => {
    const roster = [
      { personId: null, name: "Sameer Kanal", role: "Councilor" },
      { personId: null, name: "Tiffany Koyama Lane", role: "Councilor" },
    ];
    for (const [heard, name] of [
      ["Canal", "Sameer Kanal"],
      ["Knoll", "Sameer Kanal"],
      ["Koyamalain", "Tiffany Koyama Lane"],
      ["Koyama Lane", "Tiffany Koyama Lane"],
    ]) {
      const turn = [
        { start: 0, text: `Any questions? Councillor ${heard}.`, speaker: 1 },
        { start: 1, text: speech, speaker: 2 },
      ];
      expect(suggestSpeakers([...turn, ...turn], roster)).toMatchObject([
        { speaker: 2, name },
      ]);
    }
  });

  test("but not for Mr. and Ms., which commenters are called too", () => {
    const turn: [number, string][] = [
      [1, "Next is Ms. Whitlock."],
      [5, speech],
    ];
    expect(suggest([...turn, ...turn, ...turn])).toEqual({});
  });
});
