import { expect, it } from "vitest";

import {
  markdownLink,
  markdownTranscript,
  markdownWhen,
} from "./record-markdown";

it("keeps imported markup and link destinations inside the record", () => {
  expect(markdownLink("[agenda]\n# heading", "javascript:alert(1)")).toBe(
    "\\[agenda\\] # heading",
  );
  expect(markdownLink("Agenda", "https://example.org/file(1).pdf")).toBe(
    "[Agenda](https://example.org/file%281%29.pdf)",
  );
});

it("uses the meeting's local date across a UTC day boundary", () => {
  expect(
    markdownWhen({
      startAt: "2026-11-13T02:00:00Z",
      startTimeUnknown: false,
      timeZone: "America/Los_Angeles",
      status: "held",
    }),
  ).toBe("2026-11-12 18:00 America/Los_Angeles (held)");
});

it("says when a start time isn't known", () => {
  expect(
    markdownWhen({
      startAt: "2026-11-12T08:00:00Z",
      startTimeUnknown: true,
      timeZone: "America/Los_Angeles",
      status: "held",
    }),
  ).toBe("2026-11-12 (start time unknown) America/Los_Angeles (held)");
});

it("preserves speaker uncertainty and links to the original passage", () => {
  const lines = markdownTranscript("https://example.org/meeting", {
    artifactId: "artifact_1",
    provenance: {
      type: "transcript",
      origin: "machine",
      versionId: "v1",
      model: null,
      stage: null,
      sourceUrl: "https://example.org/source",
      retrievedAt: "2026-11-14T09:00:00Z",
      linkCheckedAt: null,
      contentCheckedAt: null,
    },
    title: null,
    origin: "machine",
    sourceUrl: "https://example.org/source",
    retrievedAt: "2026-11-14T09:00:00Z",
    youtubeId: null,
    model: null,
    speakers: [{ speaker: 1, name: "Lee", status: "likely", role: null }],
    passages: [
      {
        start: 62000,
        text: "Welcome",
        turns: [{ speaker: 1, start: 62000, text: "Welcome" }],
      },
    ],
  });
  expect(lines.at(-1)).toBe(
    "[1:02](https://example.org/meeting?transcript=artifact_1#t-artifact_1-62000) Speaker 1 (Lee, likely): Welcome",
  );
});
