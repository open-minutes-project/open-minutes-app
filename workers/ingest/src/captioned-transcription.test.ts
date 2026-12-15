import {
  claimWorkerJob,
  getMeetingTranscripts,
  recordCaptionCheck,
  saveMachineTranscript,
  setTranscriptionEngine,
  storeTranscript,
  type Db,
} from "@pma/db";
import { createTestDatabase } from "@pma/db/testing";
import { afterAll, beforeEach, expect, it } from "vitest";

import { startTranscriptions } from "./whisper-schedule.ts";
import type { TranscribeParams } from "./whisper.ts";

const meetingId = "meeting_01m9nx1hnafqv8dves3c34zq0m";
const videoId = "artifact_01m9nx1hnvfgv93rjbz3mqda7p";
const youtubeId = "WihTFpJ9XLA";
const item = "cg_0838-Board-" + youtubeId;
const mp3 = "Board.mp3";
const now = new Date("2026-12-13T12:00:00Z");

let db: Db;
let dispose: (() => Promise<void>) | undefined;

/**
 * Serves the recording item's metadata to the scheduler.
 * @returns The Archive response.
 */
function archive(): Promise<Response> {
  const files = [{ name: mp3, size: "3000", length: "00:30" }];
  return Promise.resolve(Response.json({ files }));
}

/**
 * Runs one scheduling pass with no Workflows started.
 * @param started Collects any Workflows started.
 * @returns The summary.
 */
async function schedule(
  started: TranscribeParams[] = [],
): ReturnType<typeof startTranscriptions> {
  return await startTranscriptions({
    db,
    fetch: archive,
    limits: { dayMinutes: 150, monthMinutes: 4500 },
    now: () => now,
    start: (p) => {
      started.push(p);
      return Promise.resolve("instance-1");
    },
  });
}

/**
 * Adds platform captions and the Archive audio findings for the seeded video.
 * @param origin Whether the captions came from YouTube or the Archive's ASR.
 * @returns Nothing.
 */
async function addCaptions(
  origin: "platform_captions" | "machine",
): Promise<void> {
  await storeTranscript(
    { db, now: () => now },
    { meetingId, youtubeId, sequence: 1 },
    {
      title:
        origin === "platform_captions"
          ? "YouTube captions"
          : "Archive automatic captions",
      origin,
      extras: {},
      sourceUrl: "https://archive.org/download/item/captions.vtt",
      text: "WEBVTT\n\n00:00:00.000 --> 00:00:05.000\nAutomatic caption.",
      mediaType: "text/vtt",
      segments: [{ start: 0, text: "Automatic caption." }],
    },
  );
  await recordCaptionCheck(db, {
    youtube_id: youtubeId,
    checked_at: now.toISOString(),
    outcome: "captions",
    archive_item: item,
    audio_file: mp3,
  });
}

/**
 * Claims the queued recording, saves its worker transcript, and returns what
 * the meeting now shows.
 * @returns The meeting's transcripts.
 */
async function saveWorkerTranscript(): ReturnType<
  typeof getMeetingTranscripts
> {
  await claimWorkerJob(db, "w-captioned", now);
  await saveMachineTranscript(
    { db, now: () => now },
    {
      youtubeId,
      audioSource: "archive",
      archiveItem: item,
      audioFile: mp3,
      engine: "worker",
      model: "mlx-community/cohere-transcribe-2.0-8bit",
      segments: [{ start: 0, text: "Machine transcript." }],
    },
  );
  return await getMeetingTranscripts(db, meetingId);
}

beforeEach(async () => {
  await dispose?.();
  ({ db, dispose } = await createTestDatabase());
  await db
    .updateTable("artifact")
    .set({ extras: JSON.stringify({ youtubeId }) })
    .where("id", "=", videoId)
    .execute();
});

afterAll(async () => {
  await dispose?.();
});

it("lets a worker transcribe platform captions while cloud engines stay captions-first", async () => {
  await addCaptions("platform_captions");
  expect((await schedule()).started).toEqual([]);
  await setTranscriptionEngine(db, "worker");
  expect((await schedule()).started).toEqual([youtubeId]);
  const transcripts = await saveWorkerTranscript();
  expect(transcripts).toHaveLength(2);
  expect(transcripts).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ origin: "platform_captions", model: null }),
      expect.objectContaining({
        origin: "machine",
        model: "mlx-community/cohere-transcribe-2.0-8bit",
      }),
    ]),
  );
});

it("lets a worker transcribe the Archive's automatic captions while cloud engines stay captions-first", async () => {
  await addCaptions("machine");
  expect((await schedule()).started).toEqual([]);
  await setTranscriptionEngine(db, "worker");
  expect((await schedule()).started).toEqual([youtubeId]);

  expect(await saveWorkerTranscript()).toEqual([
    expect.objectContaining({
      origin: "machine",
      model: "mlx-community/cohere-transcribe-2.0-8bit",
    }),
  ]);
});
