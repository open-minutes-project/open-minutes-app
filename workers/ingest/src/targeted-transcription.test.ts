import {
  finishTranscriptionJob,
  getJobRun,
  getMeetingTranscripts,
} from "@pma/db";
import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";

import { executeTargetedTranscription } from "./job-transcription.ts";
import {
  archiveAudio,
  archiveCaptions,
  clearTargetedRows,
  createTargetedMeeting,
  createTargetedFixture,
  queuedTargetedJob,
  targetedDeps,
  targetedNow,
  type TargetedFixture,
} from "./targeted-transcription.fixture.ts";
import { finishTranscription, type TranscribeParams } from "./whisper.ts";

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

it("imports captions found by a fresh Archive lookup and finishes the run", async () => {
  const jobRunId = await queuedTargetedJob(fixture.testDb.d1, meetingId);
  const started: TranscribeParams[] = [];
  const outcome = await executeTargetedTranscription(
    fixture.db,
    meetingId,
    jobRunId,
    targetedDeps(fixture.db, archiveCaptions(), { started }),
  );
  expect(outcome).toMatchObject({
    status: "succeeded",
    summary: { outcome: "captions", imported: 1 },
  });
  expect(started).toEqual([]);
  expect(await getJobRun(fixture.db, jobRunId)).toMatchObject({
    status: "succeeded",
    error: null,
    finishedAt: targetedNow.toISOString(),
  });
  expect(await getMeetingTranscripts(fixture.db, meetingId)).toMatchObject([
    { origin: "platform_captions" },
  ]);
});

it("fails the run with a readable reason when the Archive has no copy", async () => {
  const jobRunId = await queuedTargetedJob(fixture.testDb.d1, meetingId);
  const outcome = await executeTargetedTranscription(
    fixture.db,
    meetingId,
    jobRunId,
    targetedDeps(fixture.db, archiveAudio(false)),
  );
  expect(outcome).toMatchObject({
    status: "failed",
    error: expect.stringContaining("No Internet Archive copy"),
  });
  expect(await getJobRun(fixture.db, jobRunId)).toMatchObject({
    status: "failed",
    error: expect.stringContaining("No Internet Archive copy"),
  });
});

it("starts Whisper with the job run ID and completes after a successful Workflow", async () => {
  const jobRunId = await queuedTargetedJob(fixture.testDb.d1, meetingId);
  const started: TranscribeParams[] = [];
  const outcome = await executeTargetedTranscription(
    fixture.db,
    meetingId,
    jobRunId,
    targetedDeps(fixture.db, archiveAudio(), { started }),
  );
  expect(outcome).toMatchObject({ status: "running" });
  expect(started[0]).toMatchObject({
    youtubeId,
    engine: "workers-ai",
    jobRunId,
  });
  expect(await getJobRun(fixture.db, jobRunId)).toMatchObject({
    status: "running",
  });
  expect(
    await fixture.db
      .selectFrom("transcription_job")
      .selectAll()
      .executeTakeFirstOrThrow(),
  ).toMatchObject({
    status: "running",
    engine: "workers-ai",
    job_run_id: jobRunId,
  });
  await finishTranscription(
    { db: fixture.db, now: () => targetedNow },
    started[0]!,
    [[{ start: 0, text: "The meeting is called to order." }]],
    "whisper-test-model",
  );
  expect(await getJobRun(fixture.db, jobRunId)).toMatchObject({
    status: "succeeded",
    summary: {
      outcome: "transcription",
      meetings: 1,
      model: "whisper-test-model",
    },
  });
});

it("stops before starting Whisper when the budget is exhausted", async () => {
  const jobRunId = await queuedTargetedJob(fixture.testDb.d1, meetingId);
  const started: TranscribeParams[] = [];
  const outcome = await executeTargetedTranscription(
    fixture.db,
    meetingId,
    jobRunId,
    targetedDeps(fixture.db, archiveAudio(), {
      started,
      limits: { dayMinutes: 150, monthMinutes: 0 },
    }),
  );
  expect(outcome).toMatchObject({
    status: "failed",
    error: "paused: approaching the monthly transcription cap",
    summary: { outcome: "budget_stopped" },
  });
  expect(started).toEqual([]);
  expect(await getJobRun(fixture.db, jobRunId)).toMatchObject({
    status: "failed",
    error: "paused: approaching the monthly transcription cap",
  });
  expect(
    await fixture.db.selectFrom("transcription_job").selectAll().execute(),
  ).toEqual([]);
});

it("records a Workflow failure on both the recording job and the durable run", async () => {
  const jobRunId = await queuedTargetedJob(fixture.testDb.d1, meetingId);
  await executeTargetedTranscription(
    fixture.db,
    meetingId,
    jobRunId,
    targetedDeps(fixture.db, archiveAudio()),
  );
  await finishTranscriptionJob(fixture.db, youtubeId, {
    error: "Whisper crashed",
    at: new Date(targetedNow.getTime() + 60_000),
    jobRunId,
  });
  expect(await getJobRun(fixture.db, jobRunId)).toMatchObject({
    status: "failed",
    error: "Whisper crashed",
  });
  expect(
    await fixture.db
      .selectFrom("transcription_job")
      .select("status")
      .where("youtube_id", "=", youtubeId)
      .executeTakeFirstOrThrow(),
  ).toMatchObject({ status: "failed" });
});
