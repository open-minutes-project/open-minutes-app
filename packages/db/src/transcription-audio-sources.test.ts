import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";

import type { Db } from "./index.ts";
import { createTestDatabase, type TestDatabase } from "./testing.ts";

let testDb: TestDatabase;
let db: Db;

beforeAll(async () => {
  testDb = await createTestDatabase();
  db = testDb.db;
});

beforeEach(async () => {
  await db.deleteFrom("transcription_job").execute();
});

afterAll(async () => {
  await testDb.dispose();
});

test("defaults Archive jobs and stores YouTube jobs without Archive fields", async () => {
  await db
    .insertInto("transcription_job")
    .values({
      youtube_id: "Archive1234",
      workflow_id: "",
      status: "queued",
      engine: "worker",
      archive_item: "item",
      audio_file: "audio.mp3",
      audio_seconds: 30,
      started_at: "2026-12-14T12:00:00.000Z",
    })
    .execute();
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
      started_at: "2026-12-14T12:00:00.000Z",
    })
    .execute();
  expect(
    await db
      .selectFrom("transcription_job")
      .select(["youtube_id", "audio_source"])
      .orderBy("youtube_id")
      .execute(),
  ).toEqual([
    { youtube_id: "Archive1234", audio_source: "archive" },
    { youtube_id: "dQw4w9WgXcQ", audio_source: "youtube" },
  ]);
});

test("rejects jobs whose Archive fields disagree with their source", async () => {
  await expect(
    db
      .insertInto("transcription_job")
      .values({
        youtube_id: "MissingMp3",
        workflow_id: "",
        status: "queued",
        engine: "worker",
        archive_item: "item",
        audio_file: null,
        audio_seconds: 0,
        started_at: "2026-12-14T12:00:00.000Z",
      })
      .execute(),
  ).rejects.toThrow(/CHECK constraint/u);
  await expect(
    db
      .insertInto("transcription_job")
      .values({
        youtube_id: "MixedSource",
        workflow_id: "",
        status: "queued",
        engine: "worker",
        audio_source: "youtube",
        archive_item: "item",
        audio_file: "audio.mp3",
        audio_seconds: 30,
        started_at: "2026-12-14T12:00:00.000Z",
      })
      .execute(),
  ).rejects.toThrow(/CHECK constraint/u);
});
