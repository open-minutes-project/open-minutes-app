import {
  claimWorkerJob,
  createTranscriptionWorker,
  authenticateTranscriptionWorker,
  extendWorkerLease,
  getMeetingTranscripts,
  getTranscriptionUsage,
  recordCaptionCheck,
  releaseWorkerJob,
  requeueForEngine,
  revokeTranscriptionWorker,
  saveMachineTranscript,
  setTranscriptionEngine,
  type Db,
} from "@pma/db";
import { createTestDatabase } from "@pma/db/testing";
import { afterAll, beforeEach, describe, expect, it } from "vitest";

import { archiveFileUrl } from "./captions.ts";
import { cohereTranscriber, wordsToLines } from "./engines.ts";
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
 * Serves the item's metadata.
 * @param input The URL.
 * @returns The response.
 */
function archive(input: string | URL): Promise<Response> {
  if (String(input) === `https://archive.org/metadata/${item}`) {
    const files = [{ name: mp3, size: "3000", length: "00:30" }];
    return Promise.resolve(Response.json({ files }));
  }
  return Promise.resolve(new Response("", { status: 404 }));
}

/**
 * Runs a scheduling pass.
 * @param started Collects the Workflows started.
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

describe("wordsToLines", () => {
  it("breaks after sentences, long pauses and long lines", () => {
    const words = [
      { word: "Call", start: 0, end: 0.3 },
      { word: "to", start: 0.3, end: 0.4 },
      { word: "order,", start: 0.4, end: 0.8 },
      { word: "please.", start: 0.8, end: 1.2 },
      { word: "Roll", start: 1.3, end: 1.5 },
      { word: "call", start: 1.5, end: 1.8 },
      { word: "Present", start: 5, end: 5.5 },
    ];
    expect(wordsToLines(words)).toEqual([
      { start: 0, text: "Call to order, please." },
      { start: 1.3, text: "Roll call" },
      { start: 5, text: "Present" },
    ]);
  });
});

describe("cohereTranscriber", () => {
  it("posts the chunk and times lines from its words", async () => {
    let sent: FormData | undefined;
    const engine = cohereTranscriber("key", (_url, init) => {
      sent = init?.body as FormData;
      const words = [{ word: "Hello.", start: 0.5, end: 1 }];
      return Promise.resolve(Response.json({ text: "Hello.", words }));
    });
    expect(await engine.transcribe(new Uint8Array([1, 2]))).toEqual([
      { start: 0.5, text: "Hello." },
    ]);
    expect(sent?.get("model")).toBe("cohere-transcribe-2.0");
    expect(sent?.get("timestamp_granularities[]")).toBe("word");
  });

  it("reports the API's errors", async () => {
    const engine = cohereTranscriber("key", () =>
      Promise.resolve(new Response("slow down", { status: 429 })),
    );
    await expect(engine.transcribe(new Uint8Array())).rejects.toThrow(
      /429: slow down/u,
    );
  });
});

describe("worker tokens", () => {
  it("authenticates a token until it's revoked", async () => {
    const { id, token } = await createTranscriptionWorker(db, {
      name: "Mac",
      createdBy: null,
      now,
    });
    expect(token).toMatch(/^omtw_[\w-]{43}$/u);
    expect(await authenticateTranscriptionWorker(db, token, now)).toEqual({
      id,
      name: "Mac",
    });
    expect(await authenticateTranscriptionWorker(db, "omtw_x", now)).toBe(
      undefined,
    );
    expect(await revokeTranscriptionWorker(db, id, now)).toBe(true);
    expect(await authenticateTranscriptionWorker(db, token, now)).toBe(
      undefined,
    );
  });
});

describe("worker queue", () => {
  it("queues for workers, leases, and takes back expired leases", async () => {
    await setTranscriptionEngine(db, "worker");
    const started: TranscribeParams[] = [];
    expect((await schedule(started)).started).toEqual([youtubeId]);
    expect(started).toEqual([]);
    expect((await schedule()).started).toEqual([]);

    const job = await claimWorkerJob(db, "w1", now);
    expect(job).toMatchObject({ youtubeId, audioSeconds: 30 });
    expect(await claimWorkerJob(db, "w2", later(1000))).toBe(undefined);
    expect(await extendWorkerLease(db, youtubeId, "w2", now)).toBe(undefined);
    expect(await extendWorkerLease(db, youtubeId, "w1", now)).toBeDefined();
    const reclaimed = await claimWorkerJob(db, "w2", later(2 * 3_600_000));
    expect(reclaimed?.youtubeId).toBe(youtubeId);
  });

  it("gives a failed job back to the queue, outside the budget", async () => {
    await setTranscriptionEngine(db, "worker");
    await schedule();
    await claimWorkerJob(db, "w2", now);
    expect(await releaseWorkerJob(db, youtubeId, "w1", "gone", now)).toBe(
      false,
    );
    expect(await releaseWorkerJob(db, youtubeId, "w2", "no memory", now)).toBe(
      true,
    );
    await expect(
      db.selectFrom("transcription_job").selectAll().executeTakeFirstOrThrow(),
    ).resolves.toMatchObject({ status: "queued", attempts: 1 });
    expect(await getTranscriptionUsage(db, now)).toEqual({
      daySeconds: 0,
      monthSeconds: 0,
    });
  });
});

describe("worker results", () => {
  it("saves a worker's transcript with its model", async () => {
    await setTranscriptionEngine(db, "worker");
    await schedule();
    await claimWorkerJob(db, "w1", now);
    await saveMachineTranscript(
      { db, now: () => now },
      {
        youtubeId,
        audioSource: "archive",
        archiveItem: item,
        audioFile: mp3,
        engine: "worker",
        model: "mlx-community/cohere-transcribe-2.0-8bit",
        segments: [{ start: 0, text: "The quorum is present." }],
      },
    );
    const [transcript] = await getMeetingTranscripts(db, meetingId);
    expect(transcript).toMatchObject({
      model: "mlx-community/cohere-transcribe-2.0-8bit",
      sourceUrl: archiveFileUrl(item, mp3),
    });
    expect(await claimWorkerJob(db, "w1", later(1))).toBe(undefined);
  });
});

describe("requeueForEngine", () => {
  it("redoes Whisper transcripts with the chosen engine", async () => {
    const started: TranscribeParams[] = [];
    await schedule(started);
    await db.updateTable("transcription_job").set({ status: "done" }).execute();
    expect(await requeueForEngine(db, "cohere-api", now)).toBe(1);
    await setTranscriptionEngine(db, "cohere-api");
    expect((await schedule()).paused).toMatch(/COHERE_API_KEY/u);
    const summary = await startTranscriptions({
      db,
      fetch: archive,
      limits: { dayMinutes: 0, monthMinutes: 0 },
      cohereReady: true,
      now: () => now,
      start: (p) => {
        started.push(p);
        return Promise.resolve("instance-2");
      },
    });
    expect(summary.started).toEqual([youtubeId]);
    expect(started.at(-1)?.engine).toBe("cohere-api");
  });
});
