import { newTypeId, type Db } from "@pma/db";
import { createTestDatabase } from "@pma/db/testing";
import { afterAll, beforeEach, describe, expect, it } from "vitest";

import {
  dateInTitle,
  feedUrl,
  matchVideo,
  parseFeed,
  runRecordingChannels,
  type FeedVideo,
} from "./recordings.ts";

// NCSD's board; the migration moved its channel from the BoardBook source.
const BOARD = "body_01m9nvzyrnf25txmvrys5agerp";
const CHANNEL = "UCzbqv6ZzSAwdI9zaydC1NuQ";
const now = new Date("2026-12-12T20:00:00Z");

/**
 * A feed entry, as YouTube writes them.
 * @param id Video ID.
 * @param title Title.
 * @param published Publication instant.
 * @returns The entry's XML.
 */
function entry(id: string, title: string, published: string): string {
  return `<entry><id>yt:video:${id}</id><yt:videoId>${id}</yt:videoId>
    <title>${title}</title><published>${published}</published></entry>`;
}

const feed = `<?xml version="1.0"?><feed xmlns:yt="http://www.youtube.com/xml/schemas/2015">
  <title>North Clackamas Schools</title>
  ${entry("mcIuKuyAaHE", "Board Meeting", "2026-12-11T18:34:27+00:00")}
  ${entry("other000000", "Zero The Hero Swoops In &amp; Out", "2026-12-04T23:29:25+00:00")}
</feed>`;

/**
 * A feed entry for matching tests.
 * @param id Video ID.
 * @param title Title.
 * @param published Publication instant.
 * @returns The upload.
 */
function video(id: string, title: string, published: string): FeedVideo {
  return { id, title, published };
}

const meeting = { date: "2026-12-10", start: "2026-12-11T01:30:00.000Z" };

describe("feeds", () => {
  it("parses uploads, decoding entities", () => {
    expect(parseFeed(feed)).toEqual([
      video("mcIuKuyAaHE", "Board Meeting", "2026-12-11T18:34:27+00:00"),
      video(
        "other000000",
        "Zero The Hero Swoops In & Out",
        "2026-12-04T23:29:25+00:00",
      ),
    ]);
    expect(() => parseFeed("<html></html>")).toThrow(/not a YouTube/u);
  });

  it("reads dates from titles", () => {
    expect(dateInTitle("Board Meeting November 9, 2026")).toBe("2026-11-09");
    expect(dateInTitle("Board Meeting October 8 2026")).toBe("2026-10-08");
    expect(dateInTitle("Board Meeting")).toBeUndefined();
  });
});

describe("matching", () => {
  it("prefers a title with the meeting's date", () => {
    const videos = [
      video("undated0000", "Board Meeting", "2026-12-11T18:00:00+00:00"),
      video(
        "dated000000",
        "Board Meeting December 10, 2026",
        "2026-12-14T00:00:00+00:00",
      ),
    ];
    expect(matchVideo(videos, meeting, "Board Meeting")?.id).toBe(
      "dated000000",
    );
  });

  it("takes an undated upload only within three days after the start", () => {
    const soon = video("soon0000000", "Board Meeting", "2026-12-11T18:00:00Z");
    const late = video("late0000000", "Board Meeting", "2026-12-15T00:00:00Z");
    const before = video("before00000", "board meeting", "2026-12-10T00:00Z");
    expect(matchVideo([late, soon], meeting, "Board Meeting")?.id).toBe(
      "soon0000000",
    );
    expect(
      matchVideo([late, before], meeting, "Board Meeting"),
    ).toBeUndefined();
  });

  it("ignores other uploads and other dates", () => {
    const videos = [
      video("other000000", "Zero The Hero", "2026-12-11T18:00:00Z"),
      video("nov19000000", "Board Meeting November 19, 2026", "2026-12-11Z"),
    ];
    expect(matchVideo(videos, meeting, "board meeting")).toBeUndefined();
  });
});

let db: Db;
let dispose: (() => Promise<void>) | undefined;
let fetched: string[];

beforeEach(async () => {
  await dispose?.();
  ({ db, dispose } = await createTestDatabase());
  fetched = [];
});
afterAll(async () => {
  await dispose?.();
});

/**
 * Adds a scheduled board meeting.
 * @param startAt When it starts.
 * @returns Its ID.
 */
async function addMeeting(startAt: string): Promise<string> {
  const id = newTypeId("meeting");
  await db
    .insertInto("meeting")
    .values({
      id,
      title: "North Clackamas School Board",
      status: "scheduled",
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

/**
 * Runs the step against a feed response.
 * @param response What the feed answers.
 * @returns What it did.
 */
async function run(
  response = (): Response => new Response(feed),
): Promise<Awaited<ReturnType<typeof runRecordingChannels>>> {
  return await runRecordingChannels({
    db,
    fetch: (input) => {
      fetched.push(String(input));
      return Promise.resolve(response());
    },
    now: () => now,
  });
}

/**
 * A meeting's video artifacts and its status.
 * @param id The meeting.
 * @returns One row per video.
 */
async function videosOf(id: string): Promise<unknown[]> {
  return await db
    .selectFrom("artifact as a")
    .innerJoin("artifact_version as v", "v.artifact_id", "a.id")
    .innerJoin("meeting as m", "m.id", "a.meeting_id")
    .select(["a.type", "v.source_url", "m.status"])
    .where("a.meeting_id", "=", id)
    .execute();
}

describe("runRecordingChannels", () => {
  it("links the recording, marks the meeting held, and only once", async () => {
    const id = await addMeeting("2026-12-11T02:00:00Z");
    expect(await run()).toEqual({ channels: 1, linked: 1, failed: 0 });
    expect(fetched).toEqual([feedUrl(CHANNEL)]);
    expect(await videosOf(id)).toEqual([
      {
        type: "video",
        source_url: "https://www.youtube.com/watch?v=mcIuKuyAaHE",
        status: "held",
      },
    ]);
    // Nothing left to match: the feed isn't read again.
    expect(await run()).toEqual({ channels: 1, linked: 0, failed: 0 });
    expect(fetched).toHaveLength(1);
  });

  it("records a failing feed on the channel", async () => {
    await addMeeting("2026-12-11T02:00:00Z");
    const summary = await run(() => new Response("", { status: 503 }));
    expect(summary).toEqual({ channels: 1, linked: 0, failed: 1 });
    const channel = await db
      .selectFrom("recording_channel")
      .select(["last_error", "last_checked_at"])
      .executeTakeFirstOrThrow();
    expect(channel.last_error).toMatch(/503/u);
    expect(channel.last_checked_at).toBe(now.toISOString());
  });
});
