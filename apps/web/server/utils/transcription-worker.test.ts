import { describe, expect, test } from "vitest";

import {
  readClaimCapabilities,
  workerClaimResponse,
} from "./transcription-worker.ts";

describe("worker claim capabilities", () => {
  test("keeps empty and legacy requests Archive-only", () => {
    expect(readClaimCapabilities()).toEqual({
      ok: true,
      audioSources: ["archive"],
    });
    expect(readClaimCapabilities({})).toEqual({
      ok: true,
      audioSources: ["archive"],
    });
  });

  test("accepts workers that advertise YouTube support", () => {
    expect(
      readClaimCapabilities({
        capabilities: { audioSources: ["archive", "youtube"] },
      }),
    ).toEqual({
      ok: true,
      audioSources: ["archive", "youtube"],
    });
  });

  test("rejects empty, unknown and malformed source lists", () => {
    for (const body of [
      { capabilities: { audioSources: [] } },
      { capabilities: { audioSources: ["vimeo"] } },
      { capabilities: { audioSources: "youtube" } },
      { capabilities: { audioSources: ["youtube"], cookies: true } },
    ]) {
      expect(readClaimCapabilities(body).ok).toBe(false);
    }
  });
});

describe("worker claim responses", () => {
  const base = {
    youtubeId: "dQw4w9WgXcQ",
    audioSeconds: 30,
    leaseUntil: "2026-12-14T13:00:00.000Z",
  };

  test("keeps the legacy Archive URL", () => {
    expect(
      workerClaimResponse({
        ...base,
        audioSource: "archive",
        archiveItem: "item-1",
        audioFile: "Board.mp3",
      }),
    ).toEqual({
      id: base.youtubeId,
      audioSource: "archive",
      audioUrl: "https://archive.org/download/item-1/Board.mp3",
      audioSeconds: 30,
      language: "en",
      leaseUntil: base.leaseUntil,
    });
  });

  test("sends only a canonical YouTube URL for a YouTube job", () => {
    expect(
      workerClaimResponse({
        ...base,
        audioSource: "youtube",
        archiveItem: null,
        audioFile: null,
      }),
    ).toEqual({
      id: base.youtubeId,
      audioSource: "youtube",
      sourceUrl: `https://www.youtube.com/watch?v=${base.youtubeId}`,
      audioSeconds: 30,
      language: "en",
      leaseUntil: base.leaseUntil,
    });
  });
});
