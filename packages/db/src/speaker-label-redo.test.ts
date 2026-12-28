import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";

import {
  claimWorkerJob,
  getMeetingTranscriptionState,
  getMeetingTranscripts,
  hasTranscriptionWorker,
  listUnlabeledBodies,
  listUnlabeledRecordings,
  newTypeId,
  queueTranscriptionJob,
  redoWithSpeakerLabels,
  releaseWorkerJob,
  saveMachineTranscript,
  type Db,
} from "./index.ts";
import { createTestDatabase, type TestDatabase } from "./testing.ts";

const now = new Date("2026-12-28T12:00:00.000Z");
const actor = { id: "admin-redo", role: "admin" };
const request = { actor, now };

let testDb: TestDatabase;
let db: Db;
let bodies: { id: string; name: string }[];

/**
 * Adds a meeting with a recording.
 * @param youtubeId The recording.
 * @param day The day in December 2026 it was held.
 * @param bodyIds The bodies that met.
 * @returns The meeting ID.
 */
async function addMeeting(
  youtubeId: string,
  day: string,
  bodyIds: string[],
): Promise<string> {
  const id = newTypeId("meeting");
  await db
    .insertInto("meeting")
    .values({
      id,
      title: `Meeting ${youtubeId}`,
      status: "held",
      start_at: `2026-12-${day}T18:00:00Z`,
      time_zone: "America/Los_Angeles",
    })
    .execute();
  if (bodyIds.length > 0) {
    await db
      .insertInto("meeting_body")
      .values(bodyIds.map((body_id) => ({ meeting_id: id, body_id })))
      .execute();
  }
  await db
    .insertInto("artifact")
    .values({
      id: newTypeId("artifact"),
      meeting_id: id,
      type: "video",
      title: "Video",
      extras: JSON.stringify({ youtubeId }),
    })
    .execute();
  return id;
}

/**
 * Saves a worker's result for a recording, for every meeting that has it.
 * @param youtubeId The recording.
 * @param speaker The speaker of its one line, when labeled.
 * @returns Nothing.
 */
async function saveResult(youtubeId: string, speaker?: number): Promise<void> {
  await saveMachineTranscript(
    { db, now: () => now },
    {
      youtubeId,
      audioSource: "archive",
      archiveItem: `item-${youtubeId}`,
      audioFile: "a.mp3",
      engine: "worker",
      model: "test-model",
      diarizer: speaker === undefined ? null : "test-diarizer",
      segments: [
        speaker === undefined
          ? { start: 0, text: "Old words." }
          : { start: 0, text: "New words.", speaker },
      ],
    },
  );
}

/**
 * Transcribes a recording.
 * @param youtubeId The recording.
 * @param speaker The speaker of its one line, when labeled.
 * @param audioSource Where its audio came from.
 * @returns Nothing.
 */
async function transcribe(
  youtubeId: string,
  speaker?: number,
  audioSource: "archive" | "youtube" = "archive",
): Promise<void> {
  await queueTranscriptionJob(
    db,
    audioSource === "archive"
      ? {
          youtubeId,
          audioSource,
          archiveItem: `item-${youtubeId}`,
          audioFile: "a.mp3",
          audioSeconds: 3600,
        }
      : { youtubeId, audioSource },
    "worker",
    now,
  );
  await saveResult(youtubeId, speaker);
}

beforeAll(async () => {
  testDb = await createTestDatabase();
  ({ db } = testDb);
  await db
    .insertInto("auth_user")
    .values({
      id: actor.id,
      name: "Redo Admin",
      email: "redo@example.org",
      role: actor.role,
      created_at: now.toISOString(),
      updated_at: now.toISOString(),
    })
    .execute();
  bodies = await db
    .selectFrom("body")
    .select(["id", "name"])
    .orderBy("id")
    .limit(2)
    .execute();
});

beforeEach(async () => {
  await db.deleteFrom("transcription_job").execute();
  await db.deleteFrom("job_run").execute();
  await db.deleteFrom("transcription_worker").execute();
});

afterAll(async () => {
  await testDb.dispose();
});

test("counts each body's unlabeled recordings, once for shared ones", async () => {
  const [first, second] = [bodies[0]!, bodies[1]!];
  await addMeeting("joint", "01", [first.id, second.id]);
  await addMeeting("joint", "01", [first.id]);
  await addMeeting("alone", "02", [first.id]);
  await addMeeting("labeled", "03", [first.id]);
  await transcribe("joint");
  await transcribe("alone", undefined, "youtube");
  await transcribe("labeled", 1);
  expect(await listUnlabeledBodies(db)).toMatchObject([
    {
      id: first.id,
      recordings: 2,
      active: 0,
      audioSeconds: 3600,
      unknownLength: 1,
    },
    { id: second.id, recordings: 1, audioSeconds: 3600, unknownLength: 0 },
  ]);
  expect(
    (await listUnlabeledRecordings(db, { bodyId: first.id })).map(
      (r) => r.youtubeId,
    ),
  ).toEqual(["alone", "joint"]);
});

test("queues a body's recordings once, and replaces the text when done", async () => {
  const bodyId = bodies[0]!.id;
  const meetingId = await addMeeting("redo", "04", [bodyId]);
  await transcribe("redo");
  const before = await getMeetingTranscripts(db, meetingId);

  expect(
    await redoWithSpeakerLabels(testDb.d1, db, { bodyId }, request),
  ).toEqual({ queued: 1, remaining: 0 });
  expect(
    await redoWithSpeakerLabels(testDb.d1, db, { bodyId }, request),
  ).toEqual({ queued: 0, remaining: 0 });
  expect(
    await db
      .selectFrom("job_run")
      .select(["target_id", "status", "deadline_at", "requested_by"])
      .execute(),
  ).toEqual([
    {
      target_id: meetingId,
      status: "running",
      deadline_at: null,
      requested_by: actor.id,
    },
  ]);
  expect(await claimWorkerJob(db, "w1", now)).toMatchObject({
    youtubeId: "redo",
    archiveItem: "item-redo",
    audioSeconds: 3600,
  });

  await saveResult("redo", 1);
  const after = await getMeetingTranscripts(db, meetingId);
  expect(after).toMatchObject([
    {
      artifactId: before[0]!.artifactId,
      passages: [{ text: "New words.", turns: [{ speaker: 1 }] }],
    },
  ]);
  expect(await listUnlabeledRecordings(db, { meetingId })).toEqual([]);
  expect(
    await db.selectFrom("job_run").select("status").executeTakeFirst(),
  ).toEqual({ status: "succeeded" });
});

test("a redo that fails keeps the old transcript and can be asked again", async () => {
  const meetingId = await addMeeting("fails", "05", []);
  await transcribe("fails");
  await redoWithSpeakerLabels(testDb.d1, db, { meetingId }, request);
  const fail = async () => {
    await claimWorkerJob(db, "w1", now);
    await releaseWorkerJob(db, "fails", "w1", "No audio", now);
  };
  await fail();
  await fail();
  await fail();
  expect(
    await db.selectFrom("job_run").select(["status", "error"]).execute(),
  ).toEqual([{ status: "failed", error: "No audio" }]);
  expect(await getMeetingTranscripts(db, meetingId)).toMatchObject([
    { passages: [{ text: "Old words." }] },
  ]);
  expect(
    await redoWithSpeakerLabels(testDb.d1, db, { meetingId }, request),
  ).toEqual({ queued: 1, remaining: 0 });
});

test("new recordings go before redone ones, even from YouTube", async () => {
  const meetingId = await addMeeting("older", "06", []);
  await transcribe("older");
  await redoWithSpeakerLabels(testDb.d1, db, { meetingId }, request);
  await queueTranscriptionJob(
    db,
    { youtubeId: "brand-new", audioSource: "youtube" },
    "worker",
    new Date(now.getTime() + 1000),
  );
  const sources = ["archive", "youtube"] as const;
  expect(await claimWorkerJob(db, "w1", now, sources)).toMatchObject({
    youtubeId: "brand-new",
  });
  expect(await claimWorkerJob(db, "w1", now, sources)).toMatchObject({
    youtubeId: "older",
  });
});

test("a meeting offers a redo only with a worker and an unlabeled transcript", async () => {
  const meetingId = await addMeeting("offer", "07", []);
  const canRedo = async () =>
    (await getMeetingTranscriptionState(db, meetingId))?.canRedoWithLabels;
  await transcribe("offer");
  expect(await hasTranscriptionWorker(db)).toBe(false);
  expect(await canRedo()).toBe(false);
  await db
    .insertInto("transcription_worker")
    .values({
      id: newTypeId("transcription_worker"),
      name: "Mac",
      token_hash: "hash",
      created_by: actor.id,
      created_at: now.toISOString(),
      last_seen_at: null,
      revoked_at: null,
    })
    .execute();
  expect(await canRedo()).toBe(true);
  await redoWithSpeakerLabels(testDb.d1, db, { meetingId }, request);
  expect(await canRedo()).toBe(false);
  await transcribe("offer", 1);
  expect(await canRedo()).toBe(false);
});
