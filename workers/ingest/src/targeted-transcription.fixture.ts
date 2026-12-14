/** Shared database, Archive fakes and dependencies for targeted transcription tests. */
import type { D1Database } from "@cloudflare/workers-types";
import {
  createJobRun,
  jobDedupKeyForTranscription,
  newTypeId,
  type Db,
} from "@pma/db";
import { createTestDatabase, type TestDatabase } from "@pma/db/testing";

import type { TargetedTranscriptionDeps } from "./targeted-transcription.ts";
import type { TranscribeParams } from "./whisper.ts";

/** The fixed admin used by targeted transcription tests. */
export const targetedAdmin = { id: "admin-target-worker", role: "admin" };
/** A fixed instant for deterministic timestamps. */
export const targetedNow = new Date("2026-12-14T12:00:00.000Z");

/** The database shared by targeted transcription tests. */
export interface TargetedFixture {
  testDb: TestDatabase;
  db: Db;
}

/**
 * Creates the database and admin account shared by targeted tests.
 * @returns The fixture.
 */
export async function createTargetedFixture(): Promise<TargetedFixture> {
  const testDb = await createTestDatabase();
  const { db } = testDb;
  await db
    .insertInto("auth_user")
    .values({
      id: targetedAdmin.id,
      name: "Worker Admin",
      email: "worker@example.org",
      role: targetedAdmin.role,
      created_at: targetedNow.toISOString(),
      updated_at: targetedNow.toISOString(),
    })
    .execute();
  return { testDb, db };
}

/**
 * Clears jobs and settings that aren't safe to share between tests.
 * @param db The database.
 * @returns Nothing.
 */
export async function clearTargetedRows(db: Db): Promise<void> {
  await db.deleteFrom("transcription_job").execute();
  await db.deleteFrom("caption_check").execute();
  await db.deleteFrom("job_run").execute();
  await db
    .deleteFrom("app_meta")
    .where("key", "=", "transcription_engine")
    .execute();
}

/**
 * Creates a fresh meeting with its own YouTube video recording.
 * @param db The database.
 * @returns The meeting and YouTube IDs.
 */
export async function createTargetedMeeting(
  db: Db,
): Promise<{ meetingId: string; youtubeId: string }> {
  const meetingId = newTypeId("meeting");
  const youtubeId = "yt-" + newTypeId("artifact");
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
  return { meetingId, youtubeId };
}

/**
 * Creates a queued targeted job run for a meeting.
 * @param d1 The D1 binding.
 * @param meetingId The meeting.
 * @returns The job run ID.
 */
export async function queuedTargetedJob(
  d1: D1Database,
  meetingId: string,
): Promise<string> {
  return await createJobRun(d1, {
    kind: "transcription",
    trigger: "manual",
    targetId: meetingId,
    requestedBy: targetedAdmin,
    dedupKey: jobDedupKeyForTranscription(meetingId),
    queuedAt: targetedNow.toISOString(),
  });
}

/**
 * Builds an Archive fake with audio metadata.
 * @param hasArchive Whether the item exists.
 * @returns The polite-fetch stand-in.
 */
export function archiveAudio(
  hasArchive = true,
): TargetedTranscriptionDeps["fetch"] {
  return (input) => {
    const url = String(input);
    if (url.startsWith("https://archive.org/advancedsearch.php?")) {
      return Promise.resolve(
        Response.json({
          response: { docs: hasArchive ? [{ identifier: "item-1" }] : [] },
        }),
      );
    }
    if (url === "https://archive.org/metadata/item-1") {
      return Promise.resolve(
        Response.json({
          files: [{ name: "audio.mp3", size: "3000", length: "00:30" }],
        }),
      );
    }
    return Promise.resolve(new Response("", { status: 404 }));
  };
}

/**
 * Builds an Archive fake whose item has English captions.
 * @returns The polite-fetch stand-in.
 */
export function archiveCaptions(): TargetedTranscriptionDeps["fetch"] {
  return (input) => {
    const url = String(input);
    if (url.startsWith("https://archive.org/advancedsearch.php?")) {
      return Promise.resolve(
        Response.json({ response: { docs: [{ identifier: "item-1" }] } }),
      );
    }
    if (url === "https://archive.org/metadata/item-1") {
      return Promise.resolve(
        Response.json({
          files: [
            { name: "captions.en.vtt" },
            { name: "audio.mp3", size: "3000", length: "00:30" },
          ],
        }),
      );
    }
    if (url === "https://archive.org/download/item-1/captions.en.vtt") {
      return Promise.resolve(
        new Response(
          "WEBVTT\n\n00:00:00.000 --> 00:00:02.000\nHello from captions.\n",
        ),
      );
    }
    return Promise.resolve(new Response("", { status: 404 }));
  };
}

/**
 * Builds targeted dependencies with an injected Archive, limits and starter.
 * @param db The database.
 * @param fetch The Archive fetch.
 * @param options Collected Workflow params and budget overrides.
 * @returns The dependencies.
 */
export function targetedDeps(
  db: Db,
  fetch: TargetedTranscriptionDeps["fetch"],
  options?: {
    started?: TranscribeParams[];
    limits?: { dayMinutes: number; monthMinutes: number };
    cohereReady?: boolean;
  },
): TargetedTranscriptionDeps {
  const started = options?.started ?? [];
  return {
    db,
    fetch,
    limits: options?.limits ?? { dayMinutes: 150, monthMinutes: 4500 },
    ...(options?.cohereReady === undefined
      ? {}
      : { cohereReady: options.cohereReady }),
    now: () => targetedNow,
    start: (params) => {
      started.push(params);
      return Promise.resolve("workflow-1");
    },
  };
}
