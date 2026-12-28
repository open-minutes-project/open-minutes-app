import { expect, test } from "vitest";

import { toPassages } from "./transcript-lines.ts";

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
