import { describe, expect, it } from "vitest";

import { documentLinks } from "./document-links.ts";
import { formatName, recordLinkKind } from "./labels.ts";

describe("record link kinds", () => {
  it("prefers the recording type even for a player page or conflicting metadata", () => {
    expect(
      recordLinkKind("video", "text/html", "https://example.org/watch"),
    ).toBe("video");
    expect(recordLinkKind("audio", "video/mp4", null)).toBe("audio");
  });

  it.each([
    [" Application/PDF ; charset=binary", "pdf", "PDF"],
    ["audio/mpeg; codecs=mp3", "audio", "Audio"],
    ["video/mp4; codecs=avc1", "video", "Video"],
  ])("uses %s for both icon and format", (mime, kind, format) => {
    expect(
      recordLinkKind("attachment", mime, "https://example.org/file.doc"),
    ).toBe(kind);
    expect(formatName(mime)).toBe(format);
  });

  it("recognizes document artifacts and respects unknown stored media types", () => {
    for (const type of [
      "agenda",
      "packet",
      "minutes",
      "attachment",
      "transcript",
    ]) {
      expect(
        recordLinkKind(type, "text/html", "https://example.org/file.pdf"),
      ).toBe("document");
    }
    expect(
      recordLinkKind(
        null,
        "application/octet-stream",
        "https://example.org/file.mp4",
      ),
    ).toBe("link");
    expect(formatName("text/html")).toBeUndefined();
  });
});

describe("record link URL fallback", () => {
  it.each([
    ["agenda.PDF?download=1#page=2", "pdf"],
    ["recording.mp3?file=agenda.pdf", "audio"],
    ["clip.mp4#t=10", "video"],
    ["report.docx", "document"],
    ["download?file=agenda.pdf", "link"],
    ["page#recording.mp3", "link"],
  ])(
    "only uses the URL path for %s when the media type is missing",
    (path, kind) => {
      expect(recordLinkKind(null, null, `https://example.org/${path}`)).toBe(
        kind,
      );
    },
  );

  it("leaves unidentified targets generic", () => {
    expect(recordLinkKind(null, null, null)).toBe("link");
    expect(recordLinkKind("unknown", null, "invalid.pdf")).toBe("link");
    expect(recordLinkKind("unknown", "image/png", null)).toBe("link");
  });

  it("identifies an archived record using the original publisher URL", () => {
    const archiveUrl = "https://web.archive.org/web/123";
    const links = documentLinks("agenda", {
      sourceUrl: "https://example.org/agenda.pdf",
      mediaType: null,
      link: { status: "broken", archiveUrl },
    });
    expect(links).toMatchObject({ href: archiveUrl, kind: "pdf" });
  });

  it("links a redirected record at the publisher's own address", () => {
    const sourceUrl = "https://example.org/agenda.pdf";
    const links = documentLinks("agenda", {
      sourceUrl,
      mediaType: null,
      link: { status: "moved", archiveUrl: null },
    });
    expect(links).toMatchObject({ href: sourceUrl, problem: null });
  });
});
