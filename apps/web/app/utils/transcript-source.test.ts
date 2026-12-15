import { expect, test } from "vitest";

import { isTranscriptAudioSource } from "./transcript-source.ts";

test("recognizes YouTube and media files as transcript audio", () => {
  expect(
    isTranscriptAudioSource("https://www.youtube.com/watch?v=dQw4w9WgXcQ"),
  ).toBe(true);
  expect(
    isTranscriptAudioSource(
      "https://archive.org/download/item/Board.mp3?download=1",
    ),
  ).toBe(true);
});

test("keeps caption files and unrelated links out of the audio label", () => {
  expect(
    isTranscriptAudioSource("https://archive.org/download/item/captions.vtt"),
  ).toBe(false);
  expect(isTranscriptAudioSource("https://example.org/watch?v=nope")).toBe(
    false,
  );
  expect(isTranscriptAudioSource("not a URL")).toBe(false);
});
