import { describe, expect, test } from "vitest";

import { toMatchQuery, toSegments, trimSegments } from "./index.ts";

describe("toMatchQuery", () => {
  test("quotes each word so operators and punctuation are plain text", () => {
    expect(toMatchQuery("bridge NOT OR")).toBe('"bridge" "NOT" "OR"');
    expect(toMatchQuery('"Bull Run" bridge*')).toBe('"Bull Run" "bridge"');
    expect(toMatchQuery("Z0155-26")).toBe('"Z0155 26"');
    expect(toMatchQuery('  "" -- ')).toBeNull();
  });
});

describe("toSegments", () => {
  test("splits marked text into runs", () => {
    expect(toSegments("a \u0002b\u0003 c")).toEqual([
      { text: "a ", match: false },
      { text: "b", match: true },
      { text: " c", match: false },
    ]);
  });
});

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
