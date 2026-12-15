import {
  claimWorkerJob,
  getMeetingTranscripts,
  queueTranscriptionJob,
  recordCaptionCheck,
  requeueForEngine,
  saveMachineTranscript,
  setTranscriptionEngine,
  storeTranscript,
  type Db,
} from "@pma/db";
import { createTestDatabase } from "@pma/db/testing";
import { afterAll, beforeEach, describe, expect, it } from "vitest";

import { startTranscriptions } from "./whisper-schedule.ts";
import type { TranscribeParams } from "./whisper.ts";

const meetingId = "meeting_01m9nx1hnafqv8dves3c34zq0m";
const videoId = "artifact_01m9nx1hnvfgv93rjbz3mqda7p";
const youtubeId = "WihTFpJ9XLA";
const item = `cg_0838-Board-${youtubeId}`;
const mp3 = "Board.mp3";
const now = new Date("2026-12-13T12:00:00Z");
const later = (ms: number): Date => new Date(now.getTime() + ms);

let db: Db;
let dispose: (() => Promise<void>) | undefined;

/**
 * Serves Archive metadata for the seeded item.
 * @param input The requested URL.
 * @returns The fake response.
 */
function archive(input: string | URL): Promise<Response> {
  if (String(input) === `https://archive.org/metadata/${item}`) {
    return Promise.resolve(
      Response.json({ files: [{ name: mp3, size: "3000", length: "00:30" }] }),
    );
  }
  return Promise.resolve(new Response("", { status: 404 }));
}

/**
 * Runs a scheduling pass for the selected engine.
 * @returns The scheduling summary.
 */
function schedule(): ReturnType<typeof startTranscriptions> {
  return startTranscriptions({
    db,
    fetch: archive,
    limits: { dayMinutes: 150, monthMinutes: 4500 },
    now: () => now,
    start: (_params: TranscribeParams) => Promise.resolve("instance-1"),
  });
}

/** Stores YouTube captions for the seeded recording. */
async function storeCaptions(): Promise<void> {
  await storeTranscript(
    { db, now: () => now },
    { meetingId, youtubeId, sequence: 1 },
    {
      title: "Captions",
      origin: "platform_captions",
      extras: {},
      sourceUrl: "https://archive.org/download/item-1/captions.en.vtt",
      text: "WEBVTT\n\n00:00:00.000 --> 00:00:02.000\nHello.",
      mediaType: "text/vtt",
      segments: [{ start: 0, text: "Hello." }],
    },
  );
}

beforeEach(async () => {
  await dispose?.();
  ({ db, dispose } = await createTestDatabase());
  await db
    .updateTable("artifact")
    .set({ extras: JSON.stringify({ youtubeId }) })
    .where("id", "=", videoId)
    .execute();
  await recordCaptionCheck(db, {
    youtube_id: youtubeId,
    checked_at: now.toISOString(),
    outcome: "no_captions",
    archive_item: item,
    audio_file: mp3,
  });
});

afterAll(async () => {
  await dispose?.();
});

describe("worker audio capabilities", () => {
  it("skips YouTube for older workers and prefers Archive for updated ones", async () => {
    await queueTranscriptionJob(
      db,
      { youtubeId: "dQw4w9WgXcQ", audioSource: "youtube" },
      "worker",
      now,
    );
    expect(await claimWorkerJob(db, "older", now)).toBe(undefined);
    await queueTranscriptionJob(
      db,
      {
        youtubeId,
        audioSource: "archive",
        archiveItem: item,
        audioFile: mp3,
        audioSeconds: 30,
      },
      "worker",
      later(1000),
    );
    expect(
      await claimWorkerJob(db, "updated", now, ["archive", "youtube"]),
    ).toMatchObject({
      youtubeId,
      audioSource: "archive",
    });
    expect(
      await claimWorkerJob(db, "updated", later(1), ["archive", "youtube"]),
    ).toMatchObject({
      youtubeId: "dQw4w9WgXcQ",
      audioSource: "youtube",
      archiveItem: null,
      audioFile: null,
    });
  });
});

describe("automatic no-copy fallback", () => {
  it("queues public YouTube audio for workers when the Archive has no copy", async () => {
    await setTranscriptionEngine(db, "worker");
    await db
      .updateTable("caption_check")
      .set({ outcome: "not_archived", archive_item: null, audio_file: null })
      .where("youtube_id", "=", youtubeId)
      .execute();
    expect((await schedule()).started).toEqual([youtubeId]);
    await expect(
      db
        .selectFrom("transcription_job")
        .select(["audio_source", "archive_item", "audio_file", "audio_seconds"])
        .executeTakeFirstOrThrow(),
    ).resolves.toEqual({
      audio_source: "youtube",
      archive_item: null,
      audio_file: null,
      audio_seconds: 0,
    });
  });

  it("keeps YouTube fallback on the local worker engine", async () => {
    await db
      .updateTable("caption_check")
      .set({ outcome: "not_archived", archive_item: null, audio_file: null })
      .where("youtube_id", "=", youtubeId)
      .execute();
    expect(await schedule()).toEqual({ started: [], paused: null });
  });
});

describe("YouTube fallback over captions", () => {
  it("uses YouTube over captions when a worker has no Archive audio", async () => {
    await setTranscriptionEngine(db, "worker");
    await storeCaptions();
    await db
      .updateTable("caption_check")
      .set({ outcome: "captions", archive_item: item, audio_file: null })
      .where("youtube_id", "=", youtubeId)
      .execute();
    expect((await schedule()).started).toEqual([youtubeId]);
    await expect(
      db
        .selectFrom("transcription_job")
        .select("audio_source")
        .executeTakeFirstOrThrow(),
    ).resolves.toEqual({ audio_source: "youtube" });
  });

  it("waits to fall back after a failed Archive lookup", async () => {
    await setTranscriptionEngine(db, "worker");
    await db
      .updateTable("caption_check")
      .set({ outcome: "failed", archive_item: null, audio_file: null })
      .where("youtube_id", "=", youtubeId)
      .execute();
    expect((await schedule()).started).toEqual([]);
  });
});

describe("YouTube result provenance", () => {
  it("saves the model and canonical source without Archive metadata", async () => {
    await queueTranscriptionJob(
      db,
      { youtubeId, audioSource: "youtube" },
      "worker",
      now,
    );
    await claimWorkerJob(db, "w1", now, ["archive", "youtube"]);
    await saveMachineTranscript(
      { db, now: () => now },
      {
        youtubeId,
        audioSource: "youtube",
        engine: "worker",
        model: "worker-model",
        segments: [{ start: 0, text: "The quorum is present." }],
      },
    );
    expect((await getMeetingTranscripts(db, meetingId))[0]).toMatchObject({
      model: "worker-model",
      sourceUrl: `https://www.youtube.com/watch?v=${youtubeId}`,
    });
    const artifact = await db
      .selectFrom("artifact")
      .select("extras")
      .where("meeting_id", "=", meetingId)
      .where("type", "=", "transcript")
      .executeTakeFirstOrThrow();
    expect(JSON.parse(artifact.extras)).toEqual({
      audioSource: "youtube",
      via: "worker",
      model: "worker-model",
      youtubeId,
    });
  });
});

describe("YouTube requeueing", () => {
  it("requeues YouTube jobs only for transcription workers", async () => {
    await queueTranscriptionJob(
      db,
      { youtubeId, audioSource: "youtube" },
      "worker",
      now,
    );
    await db.updateTable("transcription_job").set({ status: "done" }).execute();
    expect(await requeueForEngine(db, "cohere-api", now)).toBe(0);
    await db
      .updateTable("transcription_job")
      .set({ engine: "cohere-api" })
      .execute();
    expect(await requeueForEngine(db, "worker", now)).toBe(1);
    await expect(
      db
        .selectFrom("transcription_job")
        .select(["engine", "audio_source", "audio_seconds", "status"])
        .executeTakeFirstOrThrow(),
    ).resolves.toEqual({
      engine: "worker",
      audio_source: "youtube",
      audio_seconds: 0,
      status: "queued",
    });
  });
});
