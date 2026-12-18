import {
  createJobRun,
  getMeetingTranscripts,
  recordCaptionCheck,
  TRANSCRIPT_SCAN_DEDUP_KEY,
  search,
  type Db,
} from "@pma/db";
import { createTestDatabase } from "@pma/db/testing";
import { afterAll, beforeEach, describe, expect, it } from "vitest";

import { archiveFileUrl } from "./captions.ts";
import { WHISPER_MODEL, whisperTranscriber } from "./engines.ts";
import { budgetStop, startTranscriptions } from "./whisper-schedule.ts";
import {
  finishTranscription,
  parseLength,
  planChunks,
  toBase64,
  toWebVtt,
  transcribeChunk,
  type TranscribeParams,
} from "./whisper.ts";

const meetingId = "meeting_01m9nx1hnafqv8dves3c34zq0m";
const videoId = "artifact_01m9nx1hnvfgv93rjbz3mqda7p";
const youtubeId = "WihTFpJ9XLA";
const item = `cg_0838-Board-${youtubeId}`;
const mp3 = "Board.mp3";
const now = new Date("2026-12-13T12:00:00Z");
const params: TranscribeParams = {
  youtubeId,
  archiveItem: item,
  audioFile: mp3,
  bytes: 3000,
  seconds: 30,
};

let db: Db;
let d1: D1Database;
let dispose: (() => Promise<void>) | undefined;

/**
 * Serves the item's metadata, and range requests on its MP3.
 * @param input The URL.
 * @param init The request, for its Range header.
 * @returns The response.
 */
function archive(input: string | URL, init?: RequestInit): Promise<Response> {
  const url = String(input);
  if (url === `https://archive.org/metadata/${item}`) {
    const files = [{ name: mp3, size: "3000", length: "00:30" }];
    return Promise.resolve(Response.json({ files }));
  }
  if (url === archiveFileUrl(item, mp3)) {
    const range = new Headers(init?.headers).get("range");
    return Promise.resolve(new Response("abc", { status: range ? 206 : 200 }));
  }
  return Promise.resolve(new Response("", { status: 404 }));
}

beforeEach(async () => {
  await dispose?.();
  ({ db, d1, dispose } = await createTestDatabase());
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

describe("audio chunks", () => {
  it("reads the Archive's lengths", () => {
    expect(parseLength("59:50")).toBe(3590);
    expect(parseLength("1:02:03")).toBe(3723);
    expect(parseLength("3590.5")).toBe(3590.5);
    expect(parseLength("soon")).toBeNaN();
  });

  it("splits the bytes and estimates each chunk's start", () => {
    expect(planChunks(2500, 25, 1000)).toEqual([
      { index: 0, from: 0, to: 999, offsetMs: 0 },
      { index: 1, from: 1000, to: 1999, offsetMs: 10_000 },
      { index: 2, from: 2000, to: 2499, offsetMs: 20_000 },
    ]);
  });

  it("encodes base64", () => {
    expect(toBase64(new TextEncoder().encode("hello"))).toBe("aGVsbG8=");
  });
});

describe("transcribeChunk", () => {
  it("times Whisper's segments from the start of the recording", async () => {
    const prompts: (string | undefined)[] = [];
    const segments = await transcribeChunk(
      {
        fetch: archive,
        transcriber: whisperTranscriber((_model, input) => {
          prompts.push(input.initial_prompt as string | undefined);
          return Promise.resolve({
            text: "Call to order. Roll call.",
            segments: [
              { start: 0.5, text: " Call to order." },
              { start: 2, text: " Roll call." },
              { start: 3, text: " " },
            ],
          });
        }),
      },
      params,
      { index: 1, from: 1000, to: 1999, offsetMs: 10_000 },
      "the previous words",
    );
    expect(segments).toEqual([
      { start: 10_500, text: "Call to order." },
      { start: 12_000, text: "Roll call." },
    ]);
    expect(prompts).toEqual(["the previous words"]);
  });
});

describe("toWebVtt", () => {
  it("runs each cue until the next line", () => {
    expect(
      toWebVtt([
        { start: 1000, text: "One." },
        { start: 3_723_456, text: "Two." },
      ]),
    ).toBe(
      "WEBVTT\n\n00:00:01.000 --> 01:02:03.456\nOne.\n\n01:02:03.456 --> 01:02:08.456\nTwo.\n",
    );
  });
});

/**
 * Starts jobs with the default budget, recording what was started.
 * @param started Where the started jobs' parameters go.
 * @param jobRunId The transcript scan they're part of, if any.
 * @returns The pass's summary.
 */
async function schedule(
  started: TranscribeParams[],
  jobRunId?: string,
): Promise<Awaited<ReturnType<typeof startTranscriptions>>> {
  return await startTranscriptions({
    db,
    ...(jobRunId ? { jobRunId } : {}),
    fetch: archive,
    limits: { dayMinutes: 150, monthMinutes: 4500 },
    now: () => now,
    start: (p: TranscribeParams) => {
      started.push(p);
      return Promise.resolve("instance-1");
    },
  });
}

describe("startTranscriptions and finishTranscription", () => {
  it("starts a job, then saves a searchable machine transcript", async () => {
    const started: TranscribeParams[] = [];
    expect(await schedule(started)).toEqual({
      started: [youtubeId],
      paused: null,
    });
    expect(started).toEqual([{ ...params, engine: "workers-ai" }]);
    expect((await schedule(started)).started).toEqual([]);

    await finishTranscription(
      { db, now: () => now },
      params,
      [
        [{ start: 0, text: "The quorum is present." }],
        [{ start: 10_000, text: "Motion carries." }],
      ],
      WHISPER_MODEL,
    );
    const [transcript] = await getMeetingTranscripts(db, meetingId);
    expect(transcript).toMatchObject({
      origin: "machine",
      model: WHISPER_MODEL,
      sourceUrl: archiveFileUrl(item, mp3),
    });
    expect((await search(db, { query: "quorum" })).total).toBe(1);
    await expect(
      db.selectFrom("transcription_job").selectAll().executeTakeFirstOrThrow(),
    ).resolves.toMatchObject({
      status: "done",
      audio_seconds: 30,
      model: WHISPER_MODEL,
    });
  });

  it("starts nothing once the month is nearly spent", async () => {
    const summary = await startTranscriptions({
      db,
      fetch: archive,
      limits: { dayMinutes: 150, monthMinutes: 0 },
      now: () => now,
      start: () => Promise.reject(new Error("should not start")),
    });
    expect(summary).toEqual({
      started: [],
      paused: "paused: approaching the monthly transcription cap",
    });
  });
});

describe("transcription job runs", () => {
  it("records each job as a run under the transcript scan", async () => {
    const scan = await createJobRun(d1, {
      kind: "transcript_scan",
      trigger: "schedule",
      dedupKey: TRANSCRIPT_SCAN_DEDUP_KEY,
      queuedAt: now.toISOString(),
      status: "running",
      startedAt: now.toISOString(),
    });
    const started: TranscribeParams[] = [];
    await schedule(started, scan);
    const child = await db
      .selectFrom("job_run")
      .select(["id", "kind", "status"])
      .where("parent_id", "=", scan)
      .executeTakeFirstOrThrow();
    expect(child).toMatchObject({ kind: "transcription", status: "running" });
    expect(started[0]?.jobRunId).toBe(child.id);
    await finishTranscription(
      { db, now: () => now },
      started[0]!,
      [[{ start: 0, text: "The quorum is present." }]],
      WHISPER_MODEL,
    );
    await expect(
      db
        .selectFrom("job_run")
        .select("status")
        .where("id", "=", child.id)
        .executeTakeFirstOrThrow(),
    ).resolves.toStrictEqual({ status: "succeeded" });
  });
});

describe("budgetStop", () => {
  const limits = { dayMinutes: 150, monthMinutes: 4500 };

  it("lets one long recording start on a fresh day", () => {
    expect(
      budgetStop({ daySeconds: 0, monthSeconds: 0 }, limits, 4 * 3600),
    ).toBeNull();
  });

  it("waits for tomorrow once today's minutes would run over", () => {
    expect(
      budgetStop(
        { daySeconds: 60 * 60, monthSeconds: 60 * 60 },
        limits,
        2 * 3600,
      ),
    ).toMatch(/^waiting/u);
  });

  it("pauses at 90% of the monthly cap", () => {
    expect(
      budgetStop({ daySeconds: 0, monthSeconds: 4050 * 60 }, limits, 1),
    ).toMatch(/^paused/u);
  });
});
