import { afterAll, beforeAll, describe, expect, test } from "vitest";

import {
  newTypeId,
  search,
  setTranscriptionEngine,
  transcriptStatus,
  type Db,
  type TranscriptOrigin,
} from "./index.ts";
import { createTestDatabase } from "./testing.ts";

let db: Db;
let dispose: () => Promise<void>;

const now = "2026-12-14T00:00:00Z";

beforeAll(async () => {
  ({ db, dispose } = await createTestDatabase());
});

afterAll(async () => {
  await dispose();
});

/**
 * Adds a meeting.
 * @param fields What differs from a past, held meeting.
 * @param fields.startAt When it starts.
 * @param fields.status Its status.
 * @param fields.title Its title.
 * @returns Its ID.
 */
async function addMeeting(
  fields: {
    startAt?: string;
    status?: "scheduled" | "held" | "cancelled";
    title?: string;
  } = {},
): Promise<string> {
  const id = newTypeId("meeting");
  await db
    .insertInto("meeting")
    .values({
      id,
      title: fields.title ?? "Regular Meeting",
      status: fields.status ?? "held",
      start_at: fields.startAt ?? "2026-11-01T18:00:00Z",
      time_zone: "America/Los_Angeles",
    })
    .execute();
  return id;
}

/**
 * Adds a recording or transcript to a meeting.
 * @param meetingId The meeting.
 * @param type `video` or `transcript`.
 * @param options Its YouTube ID or transcript origin.
 * @param options.youtubeId The YouTube video it is or was made from.
 * @param options.origin Where a transcript came from.
 * @returns Nothing.
 */
async function addArtifact(
  meetingId: string,
  type: "video" | "transcript",
  options: { youtubeId?: string; origin?: TranscriptOrigin } = {},
): Promise<void> {
  await db
    .insertInto("artifact")
    .values({
      id: newTypeId("artifact"),
      meeting_id: meetingId,
      type,
      origin: options.origin ?? null,
      extras: JSON.stringify(
        options.youtubeId ? { youtubeId: options.youtubeId } : {},
      ),
    })
    .execute();
}

/**
 * Records an Internet Archive lookup that found no captions.
 * @param youtubeId The video.
 * @param audioFile The audio the Archive has, or `null` if not archived.
 * @returns Nothing.
 */
async function addCaptionCheck(
  youtubeId: string,
  audioFile: string | null,
): Promise<void> {
  await db
    .insertInto("caption_check")
    .values({
      youtube_id: youtubeId,
      checked_at: now,
      outcome: audioFile ? "no_captions" : "not_archived",
      archive_item: audioFile ? "item" : null,
      audio_file: audioFile,
    })
    .execute();
}

/**
 * A meeting's transcript status.
 * @param id The meeting.
 * @returns Its status.
 */
async function statusOf(id: string): Promise<string> {
  const row = await db
    .selectFrom("meeting as m")
    .select(transcriptStatus(now).as("status"))
    .where("m.id", "=", id)
    .executeTakeFirstOrThrow();
  return row.status;
}

describe("transcriptStatus", () => {
  test("names the best transcript a meeting has", async () => {
    const id = await addMeeting();
    await addArtifact(id, "transcript", { origin: "machine" });
    expect(await statusOf(id)).toBe("machine");
    await addArtifact(id, "transcript", { origin: "platform_captions" });
    expect(await statusOf(id)).toBe("captions");
    await addArtifact(id, "transcript", { origin: "official" });
    expect(await statusOf(id)).toBe("official");
  });

  test("tells upcoming, cancelled and unrecorded meetings apart", async () => {
    expect(
      await statusOf(await addMeeting({ startAt: "2027-01-01T18:00:00Z" })),
    ).toBe("upcoming");
    expect(await statusOf(await addMeeting({ status: "cancelled" }))).toBe(
      "not_held",
    );
    expect(await statusOf(await addMeeting())).toBe("no_recording");
  });
});

describe("transcriptStatus with a recording", () => {
  test("follows a recording from waiting to transcribing", async () => {
    const id = await addMeeting();
    await addArtifact(id, "video", { youtubeId: "status-wait" });
    expect(await statusOf(id)).toBe("waiting");

    await addCaptionCheck("status-wait", "audio.mp3");
    expect(await statusOf(id)).toBe("waiting");

    await db
      .insertInto("transcription_job")
      .values({
        youtube_id: "status-wait",
        workflow_id: "wf",
        status: "running",
        archive_item: "item",
        audio_file: "audio.mp3",
        audio_seconds: 60,
        started_at: now,
      })
      .execute();
    expect(await statusOf(id)).toBe("transcribing");
  });

  test("says when a recording has no audio to transcribe", async () => {
    const archived = await addMeeting();
    await addArtifact(archived, "video", { youtubeId: "status-gone" });
    await addCaptionCheck("status-gone", null);
    expect(await statusOf(archived)).toBe("unavailable");

    await setTranscriptionEngine(db, "worker");
    expect(await statusOf(archived)).toBe("waiting");

    const elsewhere = await addMeeting();
    await addArtifact(elsewhere, "video");
    expect(await statusOf(elsewhere)).toBe("unavailable");
    await setTranscriptionEngine(db, "workers-ai");
  });
});

describe("transcriptStatus for queued worker jobs", () => {
  test("keeps a queued YouTube job waiting for its worker", async () => {
    const id = await addMeeting();
    await addArtifact(id, "video", { youtubeId: "dQw4w9WgXcQ" });
    await addCaptionCheck("dQw4w9WgXcQ", null);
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
    expect(await statusOf(id)).toBe("waiting");
  });
});

/**
 * Searches for "wombat".
 * @param transcript The transcript filter.
 * @returns Each result's meeting and its transcript status.
 */
async function ids(transcript?: "yes" | "no"): Promise<string[][]> {
  const found = await search(db, {
    query: "wombat",
    now,
    ...(transcript && { transcript }),
  });
  return found.groups.map(({ meeting }) => [meeting.id, meeting.transcript]);
}

describe("search by transcript", () => {
  test("keeps only meetings with, or without, a transcript", async () => {
    const withOne = await addMeeting({ title: "Wombat hearing" });
    await addArtifact(withOne, "transcript", { origin: "machine" });
    const without = await addMeeting({ title: "Wombat workshop" });

    expect(await ids("yes")).toEqual([[withOne, "machine"]]);
    expect(await ids("no")).toEqual([[without, "no_recording"]]);
    expect(await ids()).toHaveLength(2);
  });
});
