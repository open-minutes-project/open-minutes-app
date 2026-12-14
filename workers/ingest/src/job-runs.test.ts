import { expect, it } from "vitest";

import { linkCheckOutcome, transcriptScanOutcome } from "./job-runs.ts";
import type { TranscriptsSummary } from "./transcripts-run.ts";

it("keeps a clean transcript scan succeeded and a paused budget successful", () => {
  const summary: TranscriptsSummary = {
    checked: 2,
    imported: 1,
    failed: 0,
    started: ["video1"],
    paused: "waiting: today's transcription allowance is used",
    recordings: { channels: 1, linked: 1, failed: 0 },
    backfill: { matched: 1, unmatched: 2, transcripts: 1 },
  };
  expect(transcriptScanOutcome(summary)).toEqual({
    status: "succeeded",
    summary: {
      captions: { checked: 2, imported: 1, failed: 0 },
      whisper: {
        started: ["video1"],
        paused: "waiting: today's transcription allowance is used",
      },
      recordings: { channels: 1, linked: 1, failed: 0 },
      backfill: { matched: 1, unmatched: 2, transcripts: 1 },
    },
    error: null,
  });
});

it("marks a scan partial when individual items fail", () => {
  const outcome = transcriptScanOutcome({
    checked: 2,
    imported: 1,
    failed: 1,
    started: [],
    paused: null,
    recordings: { channels: 1, linked: 0, failed: 1 },
    backfill: "failed: upstream timed out",
  });
  expect(outcome.status).toBe("partial");
  expect(outcome.error).toContain("1 caption lookup failed");
  expect(outcome.error).toContain("1 recording channel failed");
  expect(outcome.error).toContain("Recordings backfill failed");
});

it("summarizes link counts and marks errors partial", () => {
  const errors = [{ url: "https://example.gov/a", message: "HTTP 503" }];
  expect(
    linkCheckOutcome({
      checked: 4,
      broken: 1,
      archived: 2,
      saveRequests: 3,
      errors,
    }),
  ).toEqual({
    status: "partial",
    summary: {
      checked: 4,
      broken: 1,
      archived: 2,
      saveRequests: 3,
      errorCount: 1,
      errors,
    },
    error: "https://example.gov/a: HTTP 503",
  });
});
