import {
  claimJobRun,
  finishTranscriptionJob,
  getJobRun,
  getMeetingTranscripts,
  newTypeId,
  setTranscriptionEngine,
  storeTranscript,
} from "@pma/db";
import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";

import { executeTargetedTranscription } from "./job-transcription.ts";
import {
  archiveAudio,
  archiveCaptions,
  clearTargetedRows,
  createTargetedFixture,
  createTargetedMeeting,
  queuedTargetedJob,
  targetedDeps,
  targetedNow,
  type TargetedFixture,
} from "./targeted-transcription.fixture.ts";
import type { TranscribeParams } from "./whisper.ts";

let fixture: TargetedFixture;
let meetingId: string;
let youtubeId: string;

beforeAll(async () => {
  fixture = await createTargetedFixture();
});

beforeEach(async () => {
  await clearTargetedRows(fixture.db);
  ({ meetingId, youtubeId } = await createTargetedMeeting(fixture.db));
});

afterAll(async () => {
  await fixture.testDb.dispose();
});

it("queues a worker when captions already exist and a fresh lookup finds them", async () => {
  await setTranscriptionEngine(fixture.db, "worker");
  await storeTranscript(
    { db: fixture.db, now: () => targetedNow },
    { meetingId, youtubeId, sequence: 1 },
    {
      title: "YouTube captions",
      origin: "platform_captions",
      extras: {},
      sourceUrl: "https://archive.org/download/item-1/captions.en.vtt",
      text: "WEBVTT\n\n00:00:00.000 --> 00:00:02.000\nHello from captions.\n",
      mediaType: "text/vtt",
      segments: [{ start: 0, text: "Hello from captions." }],
    },
  );
  const jobRunId = await queuedTargetedJob(fixture.testDb.d1, meetingId);
  const started: TranscribeParams[] = [];
  const outcome = await executeTargetedTranscription(
    fixture.db,
    meetingId,
    jobRunId,
    targetedDeps(fixture.db, archiveCaptions(), { started }),
  );

  expect(outcome).toMatchObject({
    status: "running",
    summary: { outcome: "queued_for_worker", engine: "worker" },
  });
  expect(started).toEqual([]);
  expect(
    await fixture.db
      .selectFrom("transcription_job")
      .select(["status", "engine", "audio_source", "job_run_id"])
      .executeTakeFirstOrThrow(),
  ).toEqual({
    status: "queued",
    engine: "worker",
    audio_source: "archive",
    job_run_id: jobRunId,
  });
  expect(await getMeetingTranscripts(fixture.db, meetingId)).toMatchObject([
    { origin: "platform_captions" },
  ]);
});

it("queues the public YouTube recording when the worker engine has no Archive MP3", async () => {
  await setTranscriptionEngine(fixture.db, "worker");
  const jobRunId = await queuedTargetedJob(fixture.testDb.d1, meetingId);
  const outcome = await executeTargetedTranscription(
    fixture.db,
    meetingId,
    jobRunId,
    targetedDeps(fixture.db, archiveAudio(false)),
  );

  expect(outcome).toMatchObject({
    status: "running",
    summary: { outcome: "queued_for_worker", engine: "worker" },
  });
  await expect(
    fixture.db
      .selectFrom("transcription_job")
      .select([
        "status",
        "engine",
        "audio_source",
        "archive_item",
        "audio_file",
        "audio_seconds",
        "job_run_id",
      ])
      .executeTakeFirstOrThrow(),
  ).resolves.toEqual({
    status: "queued",
    engine: "worker",
    audio_source: "youtube",
    archive_item: null,
    audio_file: null,
    audio_seconds: 0,
    job_run_id: jobRunId,
  });
  expect(await getJobRun(fixture.db, jobRunId)).toMatchObject({
    status: "running",
  });
});

it("queues a worker over the Archive's automatic captions", async () => {
  await setTranscriptionEngine(fixture.db, "worker");
  await storeTranscript(
    { db: fixture.db, now: () => targetedNow },
    { meetingId, youtubeId, sequence: 1 },
    {
      title: "Archive automatic captions",
      origin: "machine",
      extras: { via: "internet-archive" },
      sourceUrl: "https://archive.org/download/item-1/captions.en.asr.srt",
      text: "Hello from captions.",
      mediaType: "application/x-subrip",
      segments: [{ start: 0, text: "Hello from captions." }],
    },
  );
  const jobRunId = await queuedTargetedJob(fixture.testDb.d1, meetingId);
  const outcome = await executeTargetedTranscription(
    fixture.db,
    meetingId,
    jobRunId,
    targetedDeps(fixture.db, archiveAudio()),
  );
  expect(outcome).toMatchObject({
    status: "running",
    summary: { outcome: "queued_for_worker", engine: "worker" },
  });
});

it("does not replace an actual machine transcript with a worker", async () => {
  await setTranscriptionEngine(fixture.db, "worker");
  await storeTranscript(
    { db: fixture.db, now: () => targetedNow },
    { meetingId, youtubeId, sequence: 1 },
    {
      title: "Speech recognition",
      origin: "machine",
      extras: {},
      sourceUrl: "https://archive.org/download/item-1/audio.mp3",
      text: "WEBVTT\n\n00:00:00.000 --> 00:00:02.000\nMachine text.",
      mediaType: "text/vtt",
      segments: [{ start: 0, text: "Machine text." }],
      model: "previous-worker-model",
    },
  );
  const jobRunId = await queuedTargetedJob(fixture.testDb.d1, meetingId);
  const outcome = await executeTargetedTranscription(
    fixture.db,
    meetingId,
    jobRunId,
    targetedDeps(fixture.db, () =>
      Promise.reject(new Error("unexpected fetch")),
    ),
  );
  expect(outcome).toMatchObject({
    status: "succeeded",
    summary: { outcome: "already_transcribed" },
  });
});

it("never replaces an existing official transcript", async () => {
  await setTranscriptionEngine(fixture.db, "worker");
  const existingId = newTypeId("artifact");
  await fixture.db
    .insertInto("artifact")
    .values({
      id: existingId,
      meeting_id: meetingId,
      agenda_item_id: null,
      body_id: null,
      type: "transcript",
      title: "Official transcript",
      origin: "official",
    })
    .execute();
  const jobRunId = await queuedTargetedJob(fixture.testDb.d1, meetingId);
  const outcome = await executeTargetedTranscription(
    fixture.db,
    meetingId,
    jobRunId,
    targetedDeps(fixture.db, () =>
      Promise.reject(new Error("unexpected fetch")),
    ),
  );
  expect(outcome).toMatchObject({
    status: "succeeded",
    summary: { outcome: "already_transcribed" },
  });
  expect(await getJobRun(fixture.db, jobRunId)).toMatchObject({
    status: "succeeded",
  });
  expect(
    await fixture.db
      .selectFrom("artifact")
      .select(["id", "title"])
      .where("meeting_id", "=", meetingId)
      .where("type", "=", "transcript")
      .execute(),
  ).toEqual([{ id: existingId, title: "Official transcript" }]);
});

it("queues for a transcription worker and finishes when the worker returns", async () => {
  await setTranscriptionEngine(fixture.db, "worker");
  const jobRunId = await queuedTargetedJob(fixture.testDb.d1, meetingId);
  const outcome = await executeTargetedTranscription(
    fixture.db,
    meetingId,
    jobRunId,
    targetedDeps(fixture.db, archiveAudio()),
  );
  expect(outcome).toMatchObject({
    status: "running",
    summary: { outcome: "queued_for_worker", engine: "worker" },
  });
  expect(
    await fixture.db
      .selectFrom("transcription_job")
      .selectAll()
      .executeTakeFirstOrThrow(),
  ).toMatchObject({ status: "queued", engine: "worker", job_run_id: jobRunId });
  expect(
    await executeTargetedTranscription(
      fixture.db,
      meetingId,
      jobRunId,
      targetedDeps(fixture.db, archiveAudio()),
    ),
  ).toMatchObject({ status: "running" });
  expect(
    await fixture.db.selectFrom("transcription_job").selectAll().execute(),
  ).toHaveLength(1);
  await claimJobRun(fixture.db, jobRunId, targetedNow.toISOString());
  await finishTranscriptionJob(fixture.db, youtubeId, {
    at: new Date(targetedNow.getTime() + 60_000),
    model: "worker-model",
    meetings: 1,
  });
  expect(await getJobRun(fixture.db, jobRunId)).toMatchObject({
    status: "succeeded",
  });
});
