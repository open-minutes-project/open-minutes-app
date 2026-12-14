import { search } from "@pma/db";
import examplePlugin from "@pma/source-example";
import type { Artifact, SourcePlugin } from "@pma/source-sdk";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { checkLink } from "./links.ts";
import { runImport } from "./run.ts";
import {
  createHarness,
  DECEMBER,
  serveDocument,
  type Harness,
} from "./test-harness.ts";
import { parseZoomShareLink } from "./zoom.ts";

const ORIGIN = "https://city.zoom.us";
const SHARE = `${ORIGIN}/rec/share/abc.DEF`;
const SHARE_INFO = `${ORIGIN}/nws/recording/1.0/play/share-info/abc.DEF`;
const PLAY_INFO = `${ORIGIN}/nws/recording/1.0/play/info/play1?${new URLSearchParams(
  {
    canPlayFromShare: "true",
    from: "share_recording_detail",
    continueMode: "true",
    componentName: "rec-play",
    originRequestUrl: SHARE,
  },
)}`;
const VTT = `${ORIGIN}/rec/play/vtt?type=transcript&fid=f1&action=play`;
const TRANSCRIPT =
  "WEBVTT\n\n1\n00:00:01.000 --> 00:00:02.000\nCouncil: Hello.\n";

/** The example plugin, with a Zoom recording added to meeting 101. */
const withRecording: SourcePlugin<unknown> = Object.assign(
  Object.create(examplePlugin) as SourcePlugin<unknown>,
  {
    async getMeeting(...args: Parameters<SourcePlugin<unknown>["getMeeting"]>) {
      const plugin = examplePlugin as SourcePlugin<unknown>;
      const result = await plugin.getMeeting(...args);
      if (args[1] !== "101") return result;
      const zoom = { platform: "zoom", expires: true };
      const recording: Artifact[] = [
        { type: "video", title: "Recording", url: SHARE, extras: zoom },
        {
          type: "transcript",
          title: "Recording transcript",
          url: SHARE,
          origin: "platform_captions",
          mediaType: "text/vtt",
          extras: { ...zoom, via: "zoom-share-page" },
        },
      ];
      result.meeting.artifacts.push(...recording);
      return result;
    },
  },
);

let h: Harness;

beforeEach(async () => {
  h = await createHarness();
});

afterEach(async () => {
  await h.dispose();
});

/**
 * Serves a working Zoom recording with a transcript.
 */
function serveRecording(): void {
  const json = "application/json";
  serveDocument(
    h,
    SHARE_INFO,
    JSON.stringify({
      status: true,
      errorCode: 0,
      errorMessage: null,
      result: { redirectUrl: "/rec/play/play1" },
    }),
    json,
  );
  serveDocument(
    h,
    PLAY_INFO,
    JSON.stringify({
      status: true,
      errorCode: 0,
      errorMessage: null,
      result: { transcriptUrl: VTT.slice(ORIGIN.length) },
    }),
    json,
  );
  serveDocument(h, VTT, TRANSCRIPT, "text/vtt");
}

/**
 * Serves Zoom's answer for a deleted recording.
 */
function serveGone(): void {
  serveDocument(
    h,
    SHARE_INFO,
    JSON.stringify({
      status: false,
      errorCode: 3301,
      errorMessage: "This recording does not exist.",
      result: null,
    }),
    "application/json",
  );
}

/**
 * Imports December with the Zoom recording.
 * @returns The run's summary.
 */
async function importDecember() {
  return await runImport(h.deps([withRecording]), {
    sourceId: h.sourceId,
    trigger: "manual",
    range: DECEMBER,
  });
}

/**
 * Lists the stored versions at the share link.
 * @returns Their types and fingerprints.
 */
async function recordingVersions() {
  return await h.db
    .selectFrom("artifact_version as v")
    .innerJoin("artifact as a", "a.id", "v.artifact_id")
    .select(["a.type", "a.id", "v.content_hash", "v.media_type"])
    .where("v.source_url", "=", SHARE)
    .orderBy("a.type")
    .execute();
}

describe("Zoom recordings", () => {
  it("saves the transcript's lines and never reads the video", async () => {
    serveRecording();
    const summary = await importDecember();
    expect(summary.errors).toStrictEqual([]);
    const [transcript, video] = await recordingVersions();
    expect(video).toMatchObject({ type: "video", content_hash: null });
    expect(transcript).toMatchObject({
      type: "transcript",
      media_type: "text/vtt",
      content_hash: expect.stringMatching(/^[0-9a-f]{64}$/u),
    });
    const lines = await h.db
      .selectFrom("transcript")
      .select("segments")
      .where("artifact_id", "=", transcript!.id)
      .executeTakeFirstOrThrow();
    expect(JSON.parse(lines.segments)).toStrictEqual([
      [1000, "Council: Hello."],
    ]);
    expect((await search(h.db, { query: "hello" })).total).toBeGreaterThan(0);
    // Read once: the next run doesn't fetch it again.
    expect((await importDecember()).versionsAdded).toBe(0);
  });

  it("reports a transcript it couldn't archive as an import error", async () => {
    serveGone();
    const summary = await importDecember();
    expect(summary.errors).toMatchObject([
      { message: expect.stringContaining("before it expires") },
    ]);
  });

  it("checks the link through Zoom's API, which knows when it's deleted", async () => {
    serveGone();
    const fetch = h.deps().fetch!;
    expect(await checkLink(fetch, SHARE)).toMatchObject({
      outcome: "gone",
      detail: "Zoom: This recording does not exist.",
    });
    serveRecording();
    expect(await checkLink(fetch, SHARE)).toMatchObject({ outcome: "ok" });
  });
});

describe("parseZoomShareLink", () => {
  it("recognizes share links on any Zoom account's host", () => {
    expect(parseZoomShareLink(SHARE)).toStrictEqual({
      origin: ORIGIN,
      shareId: "abc.DEF",
    });
    expect(parseZoomShareLink("https://zoom.us.example.com/rec/share/x")).toBe(
      null,
    );
    expect(parseZoomShareLink("https://city.zoom.us/j/123")).toBe(null);
  });
});
