import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";

import {
  claimJobRun,
  createJobRun,
  failJobRun,
  getMeetingTranscriptionState,
  jobDedupKeyForTranscription,
  newTypeId,
  type Db,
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

test("shows an existing transcript and refuses to replace it", async () => {
  await addVideo();
  const transcriptId = newTypeId("artifact");
  await db
    .insertInto("artifact")
    .values({
      id: transcriptId,
      meeting_id: meetingId,
      agenda_item_id: null,
      body_id: null,
      type: "transcript",
      title: "Approved transcript",
      origin: "official",
    })
    .execute();
  expect(await getMeetingTranscriptionState(db, meetingId)).toMatchObject({
    transcriptStatus: "official",
    existingTranscript: {
      id: transcriptId,
      origin: "official",
      model: null,
    },
    eligible: false,
    unavailableReason: "This meeting already has a transcript.",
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
    unavailableReason:
      "No Internet Archive copy of this recording was found, so its captions and audio can't be checked.",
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
