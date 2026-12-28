import { expect, test } from "vitest";

import { toSegments, trimSegments } from "./index.ts";

test("trimSegments cuts a title, or drops highlights it no longer has", () => {
  const segments = toSegments("\u0002Budget\u0003 Work - \u0002June\u0003 17");
  expect(trimSegments(segments, "Budget Work")).toEqual([
    { text: "Budget", match: true },
    { text: " Work", match: false },
  ]);
  expect(trimSegments(segments, "City Council")).toEqual([
    { text: "City Council", match: false },
  ]);
});
