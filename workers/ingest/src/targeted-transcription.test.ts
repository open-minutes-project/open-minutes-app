import {
  claimJobRun,
  finishTranscriptionJob,
  getJobRun,
  getMeetingTranscripts,
  newTypeId,
  setTranscriptionEngine,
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

it("never replaces an existing transcript", async () => {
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
