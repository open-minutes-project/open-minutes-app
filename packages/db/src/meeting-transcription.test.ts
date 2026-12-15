import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";

import {
  claimJobRun,
  createJobRun,
  failJobRun,
  getMeetingTranscriptionState,
  jobDedupKeyForTranscription,
  newTypeId,
  setTranscriptionEngine,
  storeTranscript,
  type Db,
  type TranscriptOrigin,
} from "./index.ts";
import { createTestDatabase, type TestDatabase } from "./testing.ts";

let testDb: TestDatabase;
let db: Db;
let meetingId: string;
const admin = { id: "admin-target", role: "admin" };
const now = "2026-12-14T12:00:00.000Z";

/**
 * Adds a YouTube video recording to the shared meeting.
 * @param youtubeId The video ID.
 * @returns Nothing.
 */
async function addVideo(youtubeId = "targetVideo"): Promise<void> {
  await db
    .insertInto("artifact")
    .values({
      id: newTypeId("artifact"),
      meeting_id: meetingId,
      agenda_item_id: null,
      body_id: null,
      type: "video",
      title: "Video",
      origin: null,
      extras: JSON.stringify({ youtubeId }),
    })
    .execute();
}

/**
 * Adds a transcript artifact to the meeting's video.
 * @param origin Where the transcript came from.
 * @param model The model that made it, if it was speech-to-text.
 * @returns Nothing.
 */
async function addTranscript(
  origin: TranscriptOrigin,
  model: string | null = null,
): Promise<void> {
  await storeTranscript(
    { db, now: () => new Date(now) },
    { meetingId, youtubeId: "targetVideo", sequence: 0 },
    {
      title: origin === "official" ? "Approved transcript" : "Transcript",
      origin,
      extras: {},
      sourceUrl: "https://archive.org/download/item/captions.vtt",
      text: "WEBVTT\n\n00:00:00.000 --> 00:00:02.000\nHello.",
      mediaType: "text/vtt",
      segments: [{ start: 0, text: "Hello." }],
      ...(model ? { model } : {}),
    },
  );
}

beforeAll(async () => {
  testDb = await createTestDatabase();
  ({ db } = testDb);
  await db
    .insertInto("auth_user")
    .values({
      id: admin.id,
      name: "Target Admin",
      email: "target@example.org",
      role: admin.role,
      created_at: now,
      updated_at: now,
    })
    .execute();
});

beforeEach(async () => {
  meetingId = newTypeId("meeting");
  await db
    .insertInto("meeting")
    .values({
      id: meetingId,
      title: "Target Meeting",
      status: "held",
      start_at: "2026-12-10T18:00:00Z",
      time_zone: "America/Los_Angeles",
      location: "City Hall",
    })
    .execute();
  await db.deleteFrom("transcription_job").execute();
  await db.deleteFrom("job_run").execute();
  await db.deleteFrom("caption_check").execute();
  await db
    .deleteFrom("app_meta")
    .where("key", "=", "transcription_engine")
    .execute();
});

afterAll(async () => {
  await testDb.dispose();
});

test("requires a YouTube recording before offering targeted transcription", async () => {
  expect(await getMeetingTranscriptionState(db, meetingId)).toMatchObject({
    eligible: false,
    unavailableReason: "No recording of this meeting was found.",
    recording: null,
  });
  await db
    .insertInto("artifact")
    .values({
      id: newTypeId("artifact"),
      meeting_id: meetingId,
      agenda_item_id: null,
      body_id: null,
      type: "audio",
      title: "Audio",
      origin: null,
    })
    .execute();
  expect(await getMeetingTranscriptionState(db, meetingId)).toMatchObject({
    eligible: false,
    hasUnsupportedRecording: true,
    unavailableReason:
      "This recording isn't hosted on YouTube, so the caption and transcription pipeline can't process it.",
  });
  await addVideo();
  expect(await getMeetingTranscriptionState(db, meetingId)).toMatchObject({
    eligible: true,
    unavailableReason: null,
    recording: { youtubeId: "targetVideo" },
  });
});

test("shows an official transcript and refuses to replace it", async () => {
  await addVideo();
  await addTranscript("official");
  expect(await getMeetingTranscriptionState(db, meetingId)).toMatchObject({
    transcriptStatus: "official",
    existingTranscript: {
      origin: "official",
      model: null,
    },
    eligible: false,
    unavailableReason: "This meeting already has a transcript.",
  });
});

test("lets a worker transcribe caption-only meetings but refuses an actual machine transcript", async () => {
  await addVideo();
  await addTranscript("platform_captions");

  expect(await getMeetingTranscriptionState(db, meetingId)).toMatchObject({
    eligible: false,
    unavailableReason: "This meeting already has a transcript.",
    existingTranscript: { origin: "platform_captions", model: null },
  });

  await setTranscriptionEngine(db, "worker");
  expect(await getMeetingTranscriptionState(db, meetingId)).toMatchObject({
    eligible: true,
    unavailableReason: null,
    existingTranscript: { origin: "platform_captions", model: null },
  });

  await addTranscript("machine", "speech-model");
  expect(await getMeetingTranscriptionState(db, meetingId)).toMatchObject({
    eligible: false,
    unavailableReason: "This meeting already has a transcript.",
    existingTranscript: { origin: "machine", model: "speech-model" },
  });
});

test("treats the Archive's automatic captions as captions for worker eligibility", async () => {
  await addVideo();
  await addTranscript("machine");
  await setTranscriptionEngine(db, "worker");

  expect(await getMeetingTranscriptionState(db, meetingId)).toMatchObject({
    eligible: true,
    unavailableReason: null,
    existingTranscript: { origin: "machine", model: null },
  });
});

test("blocks an active request and allows a retry after an unavailable failure", async () => {
  await addVideo();
  await db
    .insertInto("caption_check")
    .values({
      youtube_id: "targetVideo",
      checked_at: now,
      outcome: "not_archived",
      archive_item: null,
      audio_file: null,
    })
    .execute();
  expect(await getMeetingTranscriptionState(db, meetingId)).toMatchObject({
    eligible: false,
    latestRequest: null,
    plannedAudioSource: null,
    unavailableReason:
      "No Internet Archive copy of this recording was found. Choose a transcription worker to fetch its public YouTube audio directly.",
  });
  const runId = await createJobRun(testDb.d1, {
    kind: "transcription",
    trigger: "manual",
    targetId: meetingId,
    requestedBy: admin,
    dedupKey: jobDedupKeyForTranscription(meetingId),
    queuedAt: now,
  });
  expect(await getMeetingTranscriptionState(db, meetingId)).toMatchObject({
    eligible: false,
    latestRequest: {
      id: runId,
      status: "queued",
      requestedBy: { name: "Target Admin" },
    },
    unavailableReason:
      "A transcription is already queued or running for this meeting.",
  });
  await claimJobRun(db, runId, now);
  await failJobRun(db, runId, {
    error: "No audio",
    summary: { outcome: "unavailable" },
    at: now,
  });
  expect(await getMeetingTranscriptionState(db, meetingId)).toMatchObject({
    eligible: true,
    unavailableReason: null,
    latestRequest: { id: runId, status: "failed", error: "No audio" },
  });
});

test("offers a worker transcription directly from YouTube when the Archive has no audio", async () => {
  await addVideo("dQw4w9WgXcQ");
  await db
    .insertInto("caption_check")
    .values({
      youtube_id: "dQw4w9WgXcQ",
      checked_at: now,
      outcome: "not_archived",
      archive_item: null,
      audio_file: null,
    })
    .execute();
  await setTranscriptionEngine(db, "worker");

  expect(await getMeetingTranscriptionState(db, meetingId)).toMatchObject({
    eligible: true,
    unavailableReason: null,
    plannedAudioSource: "youtube",
  });
});

test("still blocks a duplicate active YouTube worker job", async () => {
  await addVideo("dQw4w9WgXcQ");
  await setTranscriptionEngine(db, "worker");
  await db
    .insertInto("transcription_job")
    .values({
      youtube_id: "dQw4w9WgXcQ",
      workflow_id: "",
      status: "queued",
      engine: "worker",
      audio_source: "youtube",
      archive_item: null,
      audio_file: null,
      audio_seconds: 0,
      started_at: now,
    })
    .execute();

  expect(await getMeetingTranscriptionState(db, meetingId)).toMatchObject({
    eligible: false,
    unavailableReason:
      "This recording is already being transcribed or waiting for a transcription worker.",
  });
});
