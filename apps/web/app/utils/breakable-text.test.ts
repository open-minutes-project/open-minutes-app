import { expect, test } from "vitest";

import { breakablePieces } from "./breakable-text.ts";

test("a long email address may wrap before its punctuation", () => {
  expect(
    breakablePieces("Email communications@oregonmetro.gov. Thanks."),
  ).toEqual(["Email communications", "@oregonmetro", ".gov. Thanks."]);
});

test("short words and plain text stay whole", () => {
  expect(breakablePieces("See clackamas.us, item 4.2")).toEqual([
    "See clackamas.us, item 4.2",
  ]);
  expect(breakablePieces("")).toEqual([""]);
});

test("the pieces join back into the text", () => {
  const text = "At https://example.gov/meetings/2026?view=all&page=2\n now";
  expect(breakablePieces(text).join("")).toBe(text);
});
