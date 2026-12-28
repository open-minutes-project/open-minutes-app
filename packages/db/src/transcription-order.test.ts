import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";

import {
  claimWorkerJob,
  countWorkerBacklog,
  getMeetingTranscriptionState,
  newTypeId,
  queueTranscriptionJob,
  redoWithSpeakerLabels,
  setTranscriptionEngine,
  storeTranscript,
  type Db,
  type TranscriptOrigin,
} from "./index.ts";
import { createTestDatabase, type TestDatabase } from "./testing.ts";

const now = new Date("2026-12-28T12:00:00.000Z");
const actor = { id: "admin-order", role: "admin" };

let testDb: TestDatabase;
let db: Db;

/**
 * Adds a held meeting with recordings, in order.
 * @param startAt When it started.
 * @param youtubeIds Its recordings.
 * @returns The meeting ID.
 */
async function addMeeting(
  startAt: string,
  youtubeIds: string[],
): Promise<string> {
  const id = newTypeId("meeting");
  await db
    .insertInto("meeting")
    .values({
      id,
      title: "Meeting",
      status: "held",
      start_at: startAt,
      time_zone: "America/Los_Angeles",
    })
    .execute();
  await db
    .insertInto("artifact")
    .values(
      youtubeIds.map((youtubeId, i) => ({
        id: newTypeId("artifact"),
        meeting_id: id,
        type: "video" as const,
        title: "Video",
        sequence: i + 1,
        extras: JSON.stringify({ youtubeId }),
      })),
    )
    .execute();
  return id;
}

/**
 * Saves a transcript of one of a meeting's recordings.
 * @param meetingId The meeting.
 * @param youtubeId The recording.
 * @param origin Where the transcript came from.
 * @returns Nothing.
 */
async function addTranscript(
  meetingId: string,
  youtubeId: string,
  origin: TranscriptOrigin,
): Promise<void> {
  await storeTranscript(
    { db, now: () => now },
    { meetingId, youtubeId, sequence: 1 },
    {
      title: "Transcript",
      origin,
      extras: {},
      sourceUrl: "https://example.org/transcript.vtt",
      text: `WEBVTT ${youtubeId} ${origin}`,
      mediaType: "text/vtt",
      segments: [{ start: 0, text: "Hello." }],
      ...(origin === "machine" ? { model: "speech-model" } : {}),
    },
  );
}

/**
 * Queues a YouTube recording for a worker.
 * @param youtubeId The recording.
 * @param secondsLater How long after `now` it was queued.
 * @returns Nothing.
 */
async function queue(youtubeId: string, secondsLater = 0): Promise<void> {
  await queueTranscriptionJob(
    db,
    { youtubeId, audioSource: "youtube" },
    "worker",
    new Date(now.getTime() + secondsLater * 1000),
  );
}

/**
 * Claims the next YouTube job.
 * @returns Its recording, if any.
 */
async function claim(): Promise<string | undefined> {
  return (await claimWorkerJob(db, "w1", now, ["youtube"]))?.youtubeId;
}

beforeAll(async () => {
  testDb = await createTestDatabase();
  ({ db } = testDb);
  await db
    .insertInto("auth_user")
    .values({
      id: actor.id,
      name: "Order Admin",
      email: "order@example.org",
      role: actor.role,
      created_at: now.toISOString(),
      updated_at: now.toISOString(),
    })
    .execute();
  await setTranscriptionEngine(db, "worker");
});

beforeEach(async () => {
  await db.deleteFrom("transcription_job").execute();
  await db.deleteFrom("job_run").execute();
});

afterAll(async () => {
  await testDb.dispose();
});

test("a worker gets recent meetings before older ones", async () => {
  await addMeeting("2021-01-15T18:00:00Z", ["from-2021"]);
  await addMeeting("2026-12-27T18:00:00Z", ["this-week"]);
  await queue("from-2021");
  await queue("this-week", 1);
  expect(await claim()).toBe("this-week");
  expect(await claim()).toBe("from-2021");
});

test("redos leave room in the queue for new recordings", async () => {
  const meetingId = await addMeeting("2026-12-01T18:00:00Z", ["redone"]);
  await queue("redone");
  await addTranscript(meetingId, "redone", "machine");
  await db
    .updateTable("transcription_job")
    .set({ status: "done", finished_at: now.toISOString() })
    .execute();
  const result = await redoWithSpeakerLabels(
    testDb.d1,
    db,
    { meetingId },
    { actor, now },
  );
  expect(result.queued).toBe(1);
  expect(await countWorkerBacklog(db)).toBe(0);
  await queue("scanned");
  expect(await countWorkerBacklog(db)).toBe(1);
});

test("offers a meeting's recordings in turn, until each is transcribed", async () => {
  const meetingId = await addMeeting("2021-01-29T18:00:00Z", [
    "part1",
    "part2",
  ]);
  await addTranscript(meetingId, "part1", "platform_captions");
  await addTranscript(meetingId, "part2", "platform_captions");
  const state = async () => await getMeetingTranscriptionState(db, meetingId);
  expect(await state()).toMatchObject({
    eligible: true,
    recording: { youtubeId: "part1" },
  });
  await addTranscript(meetingId, "part1", "machine");
  expect(await state()).toMatchObject({
    eligible: true,
    recording: { youtubeId: "part2" },
    existingTranscript: { origin: "platform_captions" },
  });
  await addTranscript(meetingId, "part2", "machine");
  expect(await state()).toMatchObject({
    eligible: false,
    unavailableReason: "This meeting already has a transcript.",
  });
});

test("an official transcript covers every recording", async () => {
  const meetingId = await addMeeting("2021-02-12T18:00:00Z", ["o1", "o2"]);
  await addTranscript(meetingId, "o1", "official");
  expect(await getMeetingTranscriptionState(db, meetingId)).toMatchObject({
    eligible: false,
    existingTranscript: { origin: "official" },
  });
});
