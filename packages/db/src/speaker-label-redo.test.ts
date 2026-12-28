import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";

import {
  claimWorkerJob,
  createTranscriptionWorker,
  getMeetingTranscriptionState,
  getMeetingTranscripts,
  hasTranscriptionWorker,
  listUnlabeledBodies,
  listTranscribedRecordings,
  newTypeId,
  queueTranscriptionJob,
  redoWithSpeakerLabels,
  releaseWorkerJob,
  saveMachineTranscript,
  type Db,
  type RedoResult,
  type RedoScope,
} from "./index.ts";
import { createTestDatabase, type TestDatabase } from "./testing.ts";

const now = new Date("2026-12-28T12:00:00.000Z");
const actor = { id: "admin-redo", role: "admin" };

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
        {
          start: 0,
          text: speaker === undefined ? "Old words." : "New words.",
          ...(speaker !== undefined && { speaker }),
        },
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

/**
 * Asks for a redo as the test admin.
 * @param scope The meeting or body.
 * @returns What was queued.
 */
async function redo(scope: RedoScope): Promise<RedoResult> {
  return await redoWithSpeakerLabels(testDb.d1, db, scope, { actor, now });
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
    (await listTranscribedRecordings(db, { bodyId: first.id })).map((r) => [
      r.youtubeId,
      r.labeled,
    ]),
  ).toEqual([
    ["labeled", true],
    ["alone", false],
    ["joint", false],
  ]);
});

test("queues a body's recordings once, and replaces the text when done", async () => {
  const bodyId = bodies[0]!.id;
  const meetingId = await addMeeting("redo", "04", [bodyId]);
  await transcribe("redo");
  const before = await getMeetingTranscripts(db, meetingId);

  expect((await redo({ bodyId })).queued).toBe(1);
  expect((await redo({ bodyId })).queued).toBe(0);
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
  const run = await db.selectFrom("job_run").select("status").execute();
  expect(run).toEqual([{ status: "succeeded" }]);

  // Now that it has labels, only its own meeting can ask, and must say so.
  expect((await redo({ bodyId })).queued).toBe(0);
  expect((await redo({ meetingId })).queued).toBe(0);
  expect((await redo({ meetingId, again: true })).queued).toBe(1);
  expect((await redo({ meetingId, again: true })).queued).toBe(0);
});

test("a redo that fails keeps the old transcript and can be asked again", async () => {
  const meetingId = await addMeeting("fails", "05", []);
  await transcribe("fails");
  await redo({ meetingId });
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
  expect((await redo({ meetingId })).queued).toBe(1);
});

test("new recordings go before redone ones, even from YouTube", async () => {
  const meetingId = await addMeeting("older", "06", []);
  await transcribe("older");
  await redo({ meetingId });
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

test("a meeting offers a redo only with a worker, and says which kind", async () => {
  const meetingId = await addMeeting("offer", "07", []);
  const offered = async () =>
    (await getMeetingTranscriptionState(db, meetingId))?.redo;
  await transcribe("offer");
  expect(await hasTranscriptionWorker(db)).toBe(false);
  expect(await offered()).toBeNull();
  await createTranscriptionWorker(db, {
    name: "Mac",
    createdBy: actor.id,
    now,
  });
  expect(await offered()).toBe("add_labels");
  await redo({ meetingId });
  expect(await offered()).toBeNull();
  await transcribe("offer", 1);
  expect(await offered()).toBe("again");
});
