// cspell:ignore officedocument openxmlformats wordprocessingml

import { describe, expect, it } from "vitest";

import { formatName, recordLinkKind } from "./labels.ts";

describe("recordLinkKind", () => {
  it("prefers audio and video artifact types over other metadata", () => {
    expect(
      recordLinkKind(
        "video",
        "application/pdf",
        "https://example.org/agenda.pdf",
      ),
    ).toBe("video");
    expect(
      recordLinkKind("audio", "video/mp4", "https://example.org/recording.mp4"),
    ).toBe("audio");
  });

  it("uses stored media types, including MIME parameters", () => {
    expect(
      recordLinkKind(
        "attachment",
        "application/pdf; charset=binary",
        "https://example.org/download",
      ),
    ).toBe("pdf");
    expect(
      recordLinkKind(
        "minutes",
        "audio/mpeg; codecs=mp3",
        "https://example.org/play",
      ),
    ).toBe("audio");
    expect(
      recordLinkKind(
        "agenda",
        "video/mp4; codecs=avc1",
        "https://example.org/watch",
      ),
    ).toBe("video");
  });
});

describe("recordLinkKind document metadata", () => {
  it("classifies other published record types as documents", () => {
    for (const type of [
      "agenda",
      "packet",
      "minutes",
      "attachment",
      "transcript",
    ]) {
      expect(
        recordLinkKind(type, "text/html", "https://example.org/page"),
      ).toBe("document");
    }
    expect(
      recordLinkKind(
        "attachment",
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        null,
      ),
    ).toBe("document");
  });
});

describe("recordLinkKind URL fallback", () => {
  it("uses the path extension when no media type is stored", () => {
    expect(
      recordLinkKind(
        "agenda",
        null,
        "https://example.org/report.PDF?download=1#page=2",
      ),
    ).toBe("pdf");
    expect(
      recordLinkKind("attachment", null, "https://example.org/clip.mp4?t=4"),
    ).toBe("video");
    expect(
      recordLinkKind(
        "attachment",
        undefined,
        "https://example.org/clip.mp3#t=4",
      ),
    ).toBe("audio");
    expect(
      recordLinkKind(
        "mystery",
        null,
        "https://example.org/memo.docx?version=2",
      ),
    ).toBe("document");
  });

  it("does not mistake query strings or hostnames for file extensions", () => {
    expect(
      recordLinkKind(
        null,
        null,
        "https://pdf.example.org/download?file=agenda.pdf",
      ),
    ).toBe("link");
  });
});

describe("recordLinkKind stored media type precedence", () => {
  it("does not use a URL extension when a stored media type is present", () => {
    expect(
      recordLinkKind(
        "attachment",
        "application/octet-stream",
        "https://example.org/report.pdf",
      ),
    ).toBe("document");
    expect(
      recordLinkKind(
        null,
        "application/octet-stream",
        "https://example.org/report.pdf",
      ),
    ).toBe("link");
  });
});

describe("recordLinkKind missing data", () => {
  it("uses the generic link kind when the type cannot be established", () => {
    expect(recordLinkKind(null, null, null)).toBe("link");
    expect(
      recordLinkKind("mystery", "image/png", "https://example.org/widget"),
    ).toBe("link");
    expect(
      recordLinkKind("mystery", "image/png", "https://example.org/photo.png"),
    ).toBe("link");
  });
});

describe("formatName", () => {
  it("normalizes PDF and media types with parameters", () => {
    expect(formatName("application/pdf; charset=binary")).toBe("PDF");
    expect(formatName("audio/mpeg; codecs=mp3")).toBe("Audio");
    expect(formatName("video/mp4; codecs=avc1")).toBe("Video");
  });

  it("omits formats for web pages, other documents, and unknown types", () => {
    expect(formatName("text/html")).toBeUndefined();
    expect(formatName("application/octet-stream")).toBeUndefined();
    expect(formatName(null)).toBeUndefined();
  });
});
