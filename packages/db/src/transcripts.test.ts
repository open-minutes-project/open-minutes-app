import { afterAll, beforeAll, describe, expect, test } from "vitest";

import {
  getMeetingTranscripts,
  listCaptionCandidates,
  newTypeId,
  recordCaptionCheck,
  saveTranscript,
  search,
  toPassages,
  type Db,
} from "./index.ts";
import { createTestDatabase } from "./testing.ts";

let db: Db;
let dispose: () => Promise<void>;

const meetingId = "meeting_01m9nx1hnafqv8dves3c34zq0m";
const videoId = "artifact_01m9nx1hnvfgv93rjbz3mqda7p";
const now = new Date("2026-12-13T00:00:00Z");

beforeAll(async () => {
  ({ db, dispose } = await createTestDatabase());
  await db
    .updateTable("artifact")
    .set({ extras: JSON.stringify({ youtubeId: "WihTFpJ9XLA" }) })
    .where("id", "=", videoId)
    .execute();
});

afterAll(async () => {
  await dispose();
});

/**
 * Adds a transcript artifact of the seeded video, with one version.
 * @returns The artifact and version IDs.
 */
async function addTranscript(): Promise<{ id: string; versionId: string }> {
  const id = newTypeId("artifact");
  const versionId = newTypeId("artifact_version");
  await db
    .insertInto("artifact")
    .values({
      id,
      meeting_id: meetingId,
      type: "transcript",
      title: "English captions",
      origin: "platform_captions",
      extras: JSON.stringify({ youtubeId: "WihTFpJ9XLA" }),
    })
    .execute();
  await db
    .insertInto("artifact_version")
    .values({
      id: versionId,
      artifact_id: id,
      source_url: "https://archive.org/download/item/item.en.vtt",
      retrieved_at: now.toISOString(),
      media_type: "text/vtt",
    })
    .execute();
  return { id, versionId };
}

/**
 * Checks the meeting's transcript page data for the saved test lines.
 * @param id The transcript artifact.
 * @returns Nothing.
 */
async function expectOnePassage(id: string): Promise<void> {
  const [transcript] = await getMeetingTranscripts(db, meetingId);
  expect(transcript).toMatchObject({
    artifactId: id,
    origin: "platform_captions",
    youtubeId: "WihTFpJ9XLA",
    passages: [
      {
        start: 4640,
        text: "Good morning everyone. We will discuss the zymurgy ordinance.",
      },
    ],
  });
}

describe("toPassages", () => {
  test("groups lines into paragraphs of about a minute", () => {
    const segments = [0, 20_000, 59_000, 61_000, 130_000].map((start, i) => ({
      start,
      text: `line ${i}`,
    }));
    expect(toPassages(segments)).toEqual([
      { start: 0, text: "line 0 line 1 line 2" },
      { start: 61_000, text: "line 3" },
      { start: 130_000, text: "line 4" },
    ]);
  });

  test("returns nothing for no lines", () => {
    expect(toPassages([])).toEqual([]);
  });
});

describe("caption candidates", () => {
  test("lists a video never looked up", async () => {
    const found = await listCaptionCandidates(db, { now, limit: 10 });
    expect(found).toEqual([
      expect.objectContaining({
        artifactId: videoId,
        youtubeId: "WihTFpJ9XLA",
        lastOutcome: null,
      }),
    ]);
  });

  test("skips a video looked up recently without captions", async () => {
    await recordCaptionCheck(db, {
      youtube_id: "WihTFpJ9XLA",
      checked_at: now.toISOString(),
      outcome: "no_captions",
      archive_item: "item",
      audio_file: "item.mp3",
    });
    expect(await listCaptionCandidates(db, { now, limit: 10 })).toEqual([]);
    const later = new Date(now.getTime() + 31 * 24 * 60 * 60 * 1000);
    expect(
      await listCaptionCandidates(db, { now: later, limit: 10 }),
    ).toHaveLength(1);
  });
});

describe("saveTranscript", () => {
  test("makes the text searchable and shows it as passages", async () => {
    const { id, versionId } = await addTranscript();
    await saveTranscript(db, {
      artifactId: id,
      versionId,
      segments: [
        { start: 4640, text: "Good morning everyone." },
        { start: 6080, text: "We will discuss the zymurgy ordinance." },
      ],
    });

    const found = await search(db, { query: "zymurgy" });
    expect(found.results).toEqual([
      expect.objectContaining({ id, artifactType: "transcript" }),
    ]);
    expect(found.results[0]!.excerpt).not.toBeNull();

    await expectOnePassage(id);

    expect(await listCaptionCandidates(db, { now, limit: 10 })).toEqual([]);
  });

  test("replaces the lines when a new version is parsed", async () => {
    const { id, versionId } = await addTranscript();
    await saveTranscript(db, {
      artifactId: id,
      versionId,
      segments: [{ start: 0, text: "quixotic" }],
    });
    await saveTranscript(db, {
      artifactId: id,
      versionId,
      segments: [{ start: 0, text: "pellucid" }],
    });
    expect((await search(db, { query: "quixotic" })).total).toBe(0);
    expect((await search(db, { query: "pellucid" })).total).toBe(1);

    await db
      .updateTable("artifact")
      .set({ title: "Captions" })
      .where("id", "=", id)
      .execute();
    expect((await search(db, { query: "pellucid" })).total).toBe(1);
  });
});

describe("migration 20261214033858_youtube_ids_from_urls", () => {
  test("gives the seeded YouTube recording its video ID", async () => {
    const video = await db
      .selectFrom("artifact")
      .select("extras")
      .where("id", "=", "artifact_01m9nx1hnvfgv93rjbz3mqda7p")
      .executeTakeFirstOrThrow();
    expect(JSON.parse(video.extras)).toMatchObject({
      youtubeId: "WihTFpJ9XLA",
    });
  });
});
