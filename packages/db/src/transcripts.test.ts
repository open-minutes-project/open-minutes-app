import { afterAll, beforeAll, describe, expect, test } from "vitest";

import {
  getMeetingTranscripts,
  listCaptionCandidates,
  newTypeId,
  readSegments,
  recordCaptionCheck,
  saveMachineTranscript,
  saveTranscript,
  search,
  storeSegments,
  toPassages,
  toWebVtt,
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

  test("keeps who said what when the lines have speakers", () => {
    expect(
      toPassages([
        { start: 0, text: "Call the roll.", speaker: 1 },
        { start: 2000, text: "Here.", speaker: 2 },
        { start: 3000, text: "Present.", speaker: 2 },
        { start: 61_000, text: "Next item.", speaker: 1 },
      ]),
    ).toEqual([
      {
        start: 0,
        text: "Call the roll. Here. Present.",
        turns: [
          { speaker: 1, start: 0, text: "Call the roll." },
          { speaker: 2, start: 2000, text: "Here. Present." },
        ],
      },
      {
        start: 61_000,
        text: "Next item.",
        turns: [{ speaker: 1, start: 61_000, text: "Next item." }],
      },
    ]);
  });
});

describe("stored segments", () => {
  test("keep a speaker only on lines that have one", () => {
    const json = storeSegments([
      { start: 0, text: "Hello." },
      { start: 1000, text: "Hi.", speaker: 3 },
    ]);
    expect(json).toBe('[[0,"Hello."],[1000,"Hi.",3]]');
    expect(readSegments(json)).toEqual([
      { start: 0, text: "Hello." },
      { start: 1000, text: "Hi.", speaker: 3 },
    ]);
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
    const results = found.groups.flatMap((g) => g.results);
    expect(results).toMatchObject([{ id, artifactType: "transcript" }]);
    expect(results[0]!.excerpt).not.toBeNull();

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
      segments: [
        { start: 0, text: "Budget " + "intro ".repeat(50) },
        { start: 70000, text: "The budget discussion was pellucid." },
      ],
    });
    expect((await search(db, { query: "quixotic" })).total).toBe(0);
    // The excerpt contains both words, skipping the earlier isolated match.
    const found = await search(db, { query: "budget pellucid" });
    expect(found.total).toBe(1);
    expect(found.groups[0]?.results[0]?.passage?.start).toBe(70000);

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

describe("speaker labels from a transcription worker", () => {
  test("show as turns and stay out of the searchable text", async () => {
    await saveMachineTranscript(
      { db, now: () => now },
      {
        youtubeId: "WihTFpJ9XLA",
        audioSource: "youtube",
        engine: "worker",
        model: "mlx-community/cohere-transcribe-2.0-8bit",
        diarizer: "pyannote/speaker-diarization-community-1",
        segments: [
          { start: 0, text: "Call the roll, please.", speaker: 1 },
          { start: 3000, text: "Commissioner Ortiz?", speaker: 2 },
        ],
      },
    );
    const machine = (await getMeetingTranscripts(db, meetingId)).find(
      (t) => t.origin === "machine",
    );
    expect(machine?.passages).toEqual([
      {
        start: 0,
        text: "Call the roll, please. Commissioner Ortiz?",
        turns: [
          { speaker: 1, start: 0, text: "Call the roll, please." },
          { speaker: 2, start: 3000, text: "Commissioner Ortiz?" },
        ],
      },
    ]);
    const artifact = await db
      .selectFrom("artifact")
      .select("extras")
      .where("id", "=", machine!.artifactId)
      .executeTakeFirstOrThrow();
    expect(JSON.parse(artifact.extras)).toMatchObject({
      diarizer: "pyannote/speaker-diarization-community-1",
    });
    expect((await search(db, { query: "Speaker" })).total).toBe(0);
  });
});

describe("toWebVtt", () => {
  test("labels each cue with its voice", () => {
    expect(
      toWebVtt([
        { start: 0, text: "Hello.", speaker: 1 },
        { start: 2000, text: "Hi." },
      ]),
    ).toBe(
      "WEBVTT\n\n00:00:00.000 --> 00:00:02.000\n<v Speaker 1>Hello.\n\n00:00:02.000 --> 00:00:07.000\nHi.\n",
    );
  });
});
