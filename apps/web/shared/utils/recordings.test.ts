import { describe, expect, it } from "vitest";

import {
  playableRecording,
  playableRecordings,
  transcriptRecording,
} from "./recordings.ts";

const id = "WihTFpJ9XLA";

describe("playableRecording", () => {
  it.each([
    [`https://www.youtube.com/watch?v=${id}`, 0],
    [`https://youtu.be/${id}?si=abc`, 0],
    [`https://www.youtube.com/live/${id}?si=abc`, 0],
    [`https://www.youtube.com/embed/${id}?start=90`, 90],
    [`https://m.youtube.com/watch?v=${id}&t=7309s`, 7309],
    [`https://youtu.be/${id}?t=1h2m3s`, 3723],
    [`https://youtu.be/${id}?t=soon`, 0],
  ])("plays %s from %d seconds", (url, start) => {
    expect(playableRecording("a", url)).toEqual({
      artifactId: "a",
      kind: "youtube",
      host: "YouTube",
      href: url,
      start,
      youtubeId: id,
    });
  });

  it("plays a Swagit video from its download address", () => {
    const href = "https://greshamor.new.swagit.com/videos/409034";
    expect(playableRecording("a", href)).toEqual({
      artifactId: "a",
      kind: "video",
      host: "Swagit",
      href,
      start: 0,
      src: `${href}/download`,
    });
  });

  it("plays media files as audio or video", () => {
    expect(
      playableRecording("a", "https://www.example.org/a/Meeting.MP3"),
    ).toMatchObject({ kind: "audio", host: "example.org" });
    expect(
      playableRecording("a", "https://example.org/meeting.mp4?x=1"),
    ).toMatchObject({ kind: "video" });
  });
});

describe("other hosts", () => {
  it.each([
    "https://greshamor.new.swagit.com/events/50416",
    "https://city.zoom.us/rec/share/abc",
    "https://www.youtube.com/@ClackCo/streams",
    "https://www.youtube.com/watch?v=short",
    "https://notyoutube.com/watch?v=WihTFpJ9XLA",
    "https://notswagit.com/videos/409034",
    "http://media.example.org/meeting.mp3",
    "not a url",
  ])("leaves %s as a link", (url) => {
    expect(playableRecording("a", url)).toBeNull();
  });
});

/**
 * An artifact with one version.
 * @param artifactId Its ID.
 * @param type Its type.
 * @param sourceUrl Its address.
 * @param status What link checks found.
 * @returns The artifact.
 */
const artifact = (
  artifactId: string,
  type: string,
  sourceUrl: string,
  status = "ok",
) => ({ id: artifactId, type, versions: [{ sourceUrl, link: { status } }] });

it("lists recordings in order, without broken links or other records", () => {
  const url = `https://youtu.be/${id}`;
  const recordings = playableRecordings([
    artifact("minutes", "minutes", "https://example.org/a.mp4"),
    artifact("audio", "audio", "https://example.org/a.mp3"),
    artifact("gone", "video", url, "broken"),
    { id: "empty", type: "video", versions: [] },
    artifact("video", "video", url),
  ]);
  expect(recordings.map((r) => r.artifactId)).toEqual(["audio", "video"]);
  expect(transcriptRecording(recordings, id)?.artifactId).toBe("video");
  expect(transcriptRecording(recordings, "AAAAAAAAAAA")).toBeUndefined();
  expect(transcriptRecording(recordings, null)).toBeUndefined();
});
