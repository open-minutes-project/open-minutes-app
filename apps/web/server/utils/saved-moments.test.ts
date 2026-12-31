import { describe, expect, it } from "vitest";

import { findMoments } from "./saved-moments.ts";

const plain = {
  speakers: [],
  passages: [
    { start: 0, text: "Good evening." },
    { start: 61_000, text: "The bridge study is next." },
    { start: 125_000, text: "That ends the session." },
  ],
};

/**
 * A stored paragraph that one speaker says.
 * @param start When, in ms.
 * @param text The words.
 * @returns The paragraph.
 */
const said = (start: number, text: string) => ({
  start,
  text,
  turns: [{ speaker: 1, start, text }],
});

describe("finding saved moments", () => {
  it("finds the paragraph saved", () => {
    expect(findMoments(plain, [61_000]).get(61_000)).toEqual({
      start: 61_000,
      speaker: null,
      person: null,
      words: "The bridge study is next.",
    });
  });

  it("uses the next paragraph after a transcript was redone", () => {
    const found = findMoments(plain, [60_000, 61_001]);
    expect(found.get(60_000)?.start).toBe(61_000);
    expect(found.get(61_001)?.start).toBe(125_000);
  });

  it("finds nothing past the end", () => {
    expect(findMoments(plain, [125_001]).size).toBe(0);
  });
});

describe("describing saved moments", () => {
  it("names whoever is still talking", () => {
    const chair = {
      speaker: 1,
      status: "matched" as const,
      name: "Paul Savas",
      role: "Commissioner",
    };
    const found = findMoments(
      {
        speakers: [chair],
        passages: [said(0, "Welcome, all."), said(61_000, "Item two is next.")],
      },
      [61_000],
    );
    expect(found.get(61_000)).toMatchObject({
      speaker: "Speaker 1",
      person: chair,
    });
  });

  it("cuts a long paragraph at a word", () => {
    const text = "budget ".repeat(100).trim();
    const passages = [{ start: 0, text }];
    const words = findMoments({ speakers: [], passages }, [0]).get(0)?.words;
    expect(words).toMatch(/budget…$/u);
    expect(words?.length).toBeLessThanOrEqual(161);
  });
});
