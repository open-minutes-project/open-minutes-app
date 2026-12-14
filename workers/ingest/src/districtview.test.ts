import {
  getBackfillReview,
  getMeetingTranscripts,
  newTypeId,
  search,
  type Db,
} from "@pma/db";
import { createTestDatabase } from "@pma/db/testing";
import { afterAll, beforeEach, describe, expect, it } from "vitest";

import { PART_URL } from "./districtview-data.ts";
import { parseDistrictViewTranscript } from "./districtview-transcripts.ts";
import { matchBackfillVideo, runDistrictViewBackfill } from "./districtview.ts";
import { tarOf } from "./tar.test-helpers.ts";

const BOARD = "body_01m9nvzyrnf25txmvrys5agerp";
const CHANNEL = "UCzbqv6ZzSAwdI9zaydC1NuQ";
// "NCSD Board Meeting May 7, 2026" in the dataset.
// cspell:disable-next-line
const VIDEO = "k-ENrXloj6g";
const now = new Date("2026-12-13T00:00:00Z");

let db: Db;
let dispose: (() => Promise<void>) | undefined;
let raw: Map<string, string>;
let partFetches: number;
let meetingId: string;

/**
 * Serves a tar part holding the May 7 transcript and an unrelated file.
 * @param input The URL.
 * @returns The response.
 */
async function dataverse(input: string | URL): Promise<Response> {
  if (String(input) !== PART_URL) return new Response("", { status: 404 });
  partFetches += 1;
  const gz = new Response(
    new Blob([
      "[0:00:05] Good evening, I call this meeting to order.\n[0:01:10] The quinoa levy passes.\n",
    ])
      .stream()
      .pipeThrough(new CompressionStream("gzip")),
  );
  const tar = await tarOf([
    { name: "UCother__xyz.txt.gz", bytes: new Uint8Array(2000) },
    {
      name: `${CHANNEL}__${VIDEO}.txt.gz`,
      bytes: new Uint8Array(await gz.arrayBuffer()),
    },
  ]);
  return new Response(tar);
}

/**
 * Runs the backfill against the test world.
 * @returns What it did.
 */
async function run(): Promise<
  Awaited<ReturnType<typeof runDistrictViewBackfill>>
> {
  return await runDistrictViewBackfill({
    db,
    raw: {
      put: (key, value) => Promise.resolve(raw.set(key, value)),
      get: (key) => {
        const value = raw.get(key);
        return Promise.resolve(
          value === undefined ? null : { text: () => Promise.resolve(value) },
        );
      },
    },
    fetch: dataverse,
    now: () => now,
  });
}

/**
 * Adds a held board meeting.
 * @param startAt When it started.
 * @returns Its id.
 */
async function addBoardMeeting(startAt: string): Promise<string> {
  const id = newTypeId("meeting");
  await db
    .insertInto("meeting")
    .values({
      id,
      title: "Regular Board Meeting",
      status: "held",
      start_at: startAt,
      time_zone: "America/Los_Angeles",
    })
    .execute();
  await db
    .insertInto("meeting_body")
    .values({ meeting_id: id, body_id: BOARD, position: 0 })
    .execute();
  return id;
}

beforeEach(async () => {
  await dispose?.();
  ({ db, dispose } = await createTestDatabase());
  raw = new Map();
  partFetches = 0;
  meetingId = await addBoardMeeting("2026-05-08T01:00:00Z");
});

afterAll(async () => {
  await dispose?.();
});

// Each run checks all 138 dataset videos against the in-memory D1.
describe("runDistrictViewBackfill", { timeout: 30_000 }, () => {
  it("adds the video and its captions to the matching meeting", async () => {
    const summary = await run();
    expect(summary).toMatchObject({ matched: 1, transcripts: 1 });
    expect(summary.unmatched).toBeGreaterThan(100);
    const video = await db
      .selectFrom("artifact")
      .select(["type", "extras"])
      .where("meeting_id", "=", meetingId)
      .where("type", "=", "video")
      .executeTakeFirstOrThrow();
    expect(JSON.parse(video.extras)).toMatchObject({ youtubeId: VIDEO });
    const [transcript] = await getMeetingTranscripts(db, meetingId);
    expect(transcript).toMatchObject({
      origin: "platform_captions",
      youtubeId: VIDEO,
    });
    expect((await search(db, { query: "quinoa" })).total).toBe(1);
  });

  it("does nothing new on a second run, and reads the part once", async () => {
    await run();
    expect(await run()).toMatchObject({ matched: 0, transcripts: 0 });
    expect(partFetches).toBe(1);
    const videos = await db
      .selectFrom("artifact")
      .select("id")
      .where("meeting_id", "=", meetingId)
      .where("type", "=", "video")
      .execute();
    expect(videos).toHaveLength(1);
  });

  it("lists what's left for review", async () => {
    await run();
    const missing = await addBoardMeeting("2025-01-10T01:00:00Z");
    const review = await getBackfillReview(db);
    expect(review.unmatched.length).toBeGreaterThan(100);
    expect(review.withoutVideo.map((m) => m.id)).toEqual([missing]);
  });
});

describe("the channel listing", { timeout: 30_000 }, () => {
  it("adds the channel listing's videos after DistrictView ends", async () => {
    const october = await addBoardMeeting("2026-10-23T01:00:00Z");
    expect(await run()).toMatchObject({ matched: 2 });
    const video = await db
      .selectFrom("artifact")
      .select("extras")
      .where("meeting_id", "=", october)
      .where("type", "=", "video")
      .executeTakeFirstOrThrow();
    expect(JSON.parse(video.extras)).toMatchObject({
      // "Board Meeting October 22, 2026" in the listing.
      // cspell:disable-next-line
      youtubeId: "rJ7rOHnrIbc",
      via: "ncsd-channel-2026",
    });
  });
});

/**
 * A meeting to match against.
 * @param id Its id.
 * @param startAt When it starts.
 * @param bodyName Its convening body.
 * @returns The meeting.
 */
function meeting(id: string, startAt: string, bodyName: string) {
  return {
    id,
    title: "Meeting",
    startAt,
    timeZone: "America/Los_Angeles",
    bodyName,
  };
}
const board = meeting("board", "2026-05-13T01:00:00Z", "Board of Directors");
const budget = meeting("budget", "2026-05-13T01:30:00Z", "Budget Committee");

describe("matchBackfillVideo", () => {
  it("matches by local date and body", () => {
    const video = {
      title: "Budget Committee Meeting May 12, 2026",
      published_at: "2026-05-13T14:59:00Z",
      meeting_date: "2026-05-12",
    };
    expect(matchBackfillVideo(video, [board, budget])).toEqual({
      meetingId: "budget",
    });
    expect(
      matchBackfillVideo({ ...video, title: "Board Meeting" }, [board, budget]),
    ).toEqual({ meetingId: "board" });
  });

  it("matches an undated upload published within three days", () => {
    const video = {
      title: "Board Meeting",
      published_at: "2026-05-14T06:00:00Z",
      meeting_date: null,
    };
    expect(matchBackfillVideo(video, [board])).toEqual({ meetingId: "board" });
    expect(
      matchBackfillVideo({ ...video, published_at: "2026-05-20T00:00:00Z" }, [
        board,
      ]),
    ).toEqual({ reason: "no meeting that day" });
  });

  it("says why when it can't choose", () => {
    const video = {
      title: "Board Meeting",
      published_at: "2026-05-13T14:59:00Z",
      meeting_date: "2026-05-12",
    };
    expect(
      matchBackfillVideo(video, [board, { ...board, id: "other" }]),
    ).toEqual({ reason: "several meetings that day" });
    expect(matchBackfillVideo(video, [budget])).toEqual({
      reason: "no meeting of that body",
    });
  });
});

describe("parseDistrictViewTranscript", () => {
  it("reads timestamped lines and skips the rest", () => {
    expect(
      parseDistrictViewTranscript(
        "[0:00:05] Hello.\n\n[1:02:03]  Bye. \nnoise\n",
      ),
    ).toEqual([
      { start: 5000, text: "Hello." },
      { start: 3_723_000, text: "Bye." },
    ]);
    expect(parseDistrictViewTranscript("<No transcript available>")).toEqual(
      [],
    );
  });
});
