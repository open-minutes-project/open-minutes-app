import { getMeetingTranscripts, search, type Db } from "@pma/db";
import { createTestDatabase } from "@pma/db/testing";
import { afterAll, beforeEach, describe, expect, it } from "vitest";

import { archiveFileUrl, pickCaptionFile, runCaptions } from "./captions.ts";
import type { DocumentStore } from "./documents.ts";

const meetingId = "meeting_01m9nx1hnafqv8dves3c34zq0m";
const videoId = "artifact_01m9nx1hnvfgv93rjbz3mqda7p";
const youtubeId = "WihTFpJ9XLA";
const item = `cg_0838-Board_Meeting-${youtubeId}`;
const vttName = `Board_Meeting-${youtubeId}.en.vtt`;
const now = new Date("2026-12-13T00:00:00Z");

const searchUrl = `https://archive.org/advancedsearch.php?${new URLSearchParams(
  {
    q: `youtube-id:"${youtubeId}"`,
    "fl[]": "identifier",
    rows: "1",
    output: "json",
  },
)}`;
const metadataUrl = `https://archive.org/metadata/${item}`;

let db: Db;
let dispose: () => Promise<void>;
let responses: Map<string, string>;
let documents: Map<string, string>;

/**
 * Serves the saved responses by URL; anything else is a 404.
 * @param input The URL.
 * @returns The response.
 */
function fakeFetch(input: string | URL): Promise<Response> {
  const body = responses.get(String(input));
  return Promise.resolve(
    body === undefined
      ? new Response("", { status: 404 })
      : new Response(body, { status: 200 }),
  );
}

const store: DocumentStore = {
  head: (key) => Promise.resolve(documents.has(key) ? {} : null),
  put(key, value) {
    documents.set(key, typeof value === "string" ? value : "bytes");
    return Promise.resolve(null);
  },
};

/**
 * Runs a caption lookup at `now`.
 * @returns What it did.
 */
async function run(): Promise<Awaited<ReturnType<typeof runCaptions>>> {
  return await runCaptions({
    db,
    documents: store,
    fetch: fakeFetch,
    now: () => now,
  });
}

beforeEach(async () => {
  await dispose?.();
  ({ db, dispose } = await createTestDatabase());
  await db
    .updateTable("artifact")
    .set({ extras: JSON.stringify({ youtubeId }) })
    .where("id", "=", videoId)
    .execute();
  documents = new Map();
  responses = new Map([
    [searchUrl, JSON.stringify({ response: { docs: [{ identifier: item }] } })],
    [
      metadataUrl,
      JSON.stringify({
        files: [{ name: vttName }, { name: `Board_Meeting-${youtubeId}.mp3` }],
      }),
    ],
    [
      archiveFileUrl(item, vttName),
      "WEBVTT\n\n00:00:01.000 --> 00:00:02.000\nThe zymurgy ordinance passes.\n",
    ],
  ]);
});

afterAll(async () => {
  await dispose();
});

describe("runCaptions", () => {
  it("imports the Archive's captions as a searchable transcript", async () => {
    expect(await run()).toEqual({ checked: 1, imported: 1, failed: 0 });
    const [transcript] = await getMeetingTranscripts(db, meetingId);
    expect(transcript).toMatchObject({
      origin: "platform_captions",
      youtubeId,
      sourceUrl: archiveFileUrl(item, vttName),
      passages: [{ start: 1000, text: "The zymurgy ordinance passes." }],
    });
    expect((await search(db, { query: "zymurgy" })).total).toBe(1);
    expect(documents.size).toBe(1);
    expect(await run()).toEqual({ checked: 0, imported: 0, failed: 0 });
  });

  it("records a mirrored video without captions, with its audio", async () => {
    responses.set(
      metadataUrl,
      JSON.stringify({ files: [{ name: "Board_Meeting.mp3" }] }),
    );
    expect(await run()).toEqual({ checked: 1, imported: 0, failed: 0 });
    const check = await db
      .selectFrom("caption_check")
      .selectAll()
      .executeTakeFirstOrThrow();
    expect(check).toMatchObject({
      outcome: "no_captions",
      archive_item: item,
      audio_file: "Board_Meeting.mp3",
    });
    expect(await run()).toEqual({ checked: 0, imported: 0, failed: 0 });
  });

  it("records a video the Archive doesn't have", async () => {
    responses.set(searchUrl, JSON.stringify({ response: { docs: [] } }));
    await run();
    const check = await db
      .selectFrom("caption_check")
      .select("outcome")
      .executeTakeFirstOrThrow();
    expect(check.outcome).toBe("not_archived");
  });

  it("records a failure and carries on", async () => {
    responses.delete(archiveFileUrl(item, vttName));
    expect(await run()).toEqual({ checked: 1, imported: 0, failed: 1 });
    expect(await getMeetingTranscripts(db, meetingId)).toEqual([]);
  });
});

describe("pickCaptionFile", () => {
  it("prefers YouTube's captions to the Archive's speech recognition", () => {
    expect(pickCaptionFile(["a.en.asr.srt", "a.en.vtt", "a.es.vtt"])).toEqual(
      expect.objectContaining({
        name: "a.en.vtt",
        origin: "platform_captions",
      }),
    );
    expect(pickCaptionFile(["a.en.asr.srt"])).toEqual(
      expect.objectContaining({ origin: "machine" }),
    );
    expect(pickCaptionFile(["a.mp3"])).toBeNull();
  });
});
