import { describe, expect, it } from "vitest";

import {
  agendaItemStart,
  parsePassageAnchor,
  passageAnchor,
  passageHref,
  pickTranscript,
} from "./transcript-anchors.ts";

const a = "artifact_01m9nx1hnvfzzzzzzzzzzzzzzz";
const b = "artifact_01m9nx1hnvfyyyyyyyyyyyyyyy";
const transcripts = [
  { artifactId: a, passages: [{ start: 0 }, { start: 60_000 }] },
  { artifactId: b, passages: [{ start: 5000 }, { start: 125_000 }] },
];

describe("passage anchors", () => {
  it("names a paragraph by its transcript and start", () => {
    expect(passageAnchor(a, 60_000)).toBe(`t-${a}-60000`);
    expect(parsePassageAnchor(passageAnchor(a, 60_000))).toEqual({
      artifactId: a,
      start: 60_000,
    });
  });

  it("still reads the older form that numbered transcripts", () => {
    expect(parsePassageAnchor("t-1-65000")).toEqual({
      index: 1,
      start: 65_000,
    });
  });

  it("ignores other fragments", () => {
    expect(parsePassageAnchor("agenda")).toBeNull();
    expect(parsePassageAnchor("t-artifact_nope-1")).toBeNull();
  });

  it("links a paragraph with its transcript selected", () => {
    expect(passageHref("/meetings/m/x", b, 5000)).toBe(
      `/meetings/m/x?transcript=${b}#t-${b}-5000`,
    );
  });

  it("keeps a link valid when transcripts are reordered", () => {
    const reordered = transcripts.toReversed();
    expect(pickTranscript(reordered, b)?.artifactId).toBe(b);
    expect(pickTranscript(transcripts, b)?.artifactId).toBe(b);
  });
});

describe("pickTranscript", () => {
  it("defaults to the first in the existing order", () => {
    expect(pickTranscript(transcripts, null)?.artifactId).toBe(a);
    expect(pickTranscript(transcripts, "artifact_gone")?.artifactId).toBe(a);
    expect(pickTranscript([], a)).toBeUndefined();
  });
});

describe("agendaItemStart", () => {
  it("lands on a paragraph starting exactly at the offset", () => {
    expect(
      agendaItemStart({ artifactId: a, offset: 60_000 }, transcripts),
    ).toEqual({ artifactId: a, offset: 60_000, passage: 60_000 });
  });

  it("lands on the first paragraph after the offset", () => {
    expect(
      agendaItemStart({ artifactId: b, offset: 6000 }, transcripts),
    ).toEqual({ artifactId: b, offset: 6000, passage: 125_000 });
  });

  it("uses only the transcript the offset belongs to", () => {
    // `a` has a paragraph at 60s, but the offset was recorded against `b`.
    expect(
      agendaItemStart({ artifactId: b, offset: 60_000 }, transcripts)?.passage,
    ).toBe(125_000);
  });

  it("gives no link when the transcript is missing", () => {
    expect(
      agendaItemStart({ artifactId: "artifact_gone", offset: 0 }, transcripts),
    ).toBeNull();
    expect(agendaItemStart({ artifactId: a, offset: 0 }, [])).toBeNull();
  });

  it("gives no link past the transcript's last paragraph", () => {
    expect(
      agendaItemStart({ artifactId: a, offset: 61_000 }, transcripts),
    ).toBeNull();
  });

  it("gives no link without a verified start", () => {
    expect(agendaItemStart(null, transcripts)).toBeNull();
    expect(
      agendaItemStart({ artifactId: a, offset: -1 }, transcripts),
    ).toBeNull();
  });
});
