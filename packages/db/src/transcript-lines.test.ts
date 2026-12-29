import { expect, test } from "vitest";

import { passagesInRange, toPassages } from "./transcript-lines.ts";

test("a line without a speaker isn't given to the one before it", () => {
  const [passage] = toPassages([
    { start: 0, text: "Commissioner Ortiz?", speaker: 1 },
    { start: 2000, text: "Aye." },
    { start: 3000, text: "Commissioner Lee?", speaker: 1 },
  ]);
  expect(passage?.turns).toEqual([
    { speaker: 1, start: 0, text: "Commissioner Ortiz?" },
    { speaker: null, start: 2000, text: "Aye." },
    { speaker: 1, start: 3000, text: "Commissioner Lee?" },
  ]);
});

test("a time range keeps overlapping paragraphs intact and excludes gaps", () => {
  const passages = toPassages([
    { start: 0, text: "Call the roll.", speaker: 1 },
    { start: 55_000, text: "Present.", speaker: 2 },
    { start: 60_000, text: "The motion passes.", speaker: 1 },
    { start: 180_000, text: "Next item.", speaker: 1 },
  ]);
  expect(passagesInRange(passages, 50_000, 170_000)).toEqual(
    passages.slice(0, 2),
  );
  expect(passagesInRange(passages, 60_000, 180_000)).toEqual([passages[1]]);
  expect(passagesInRange(passages, 120_000, 180_000)).toEqual([]);
  expect(passagesInRange(passages, 240_000, 250_000)).toEqual([]);
});
