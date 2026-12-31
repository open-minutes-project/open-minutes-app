import { youTubeVideoId } from "@pma/db";
import { describe, expect, it } from "vitest";

import { withYouTubeId } from "./youtube.ts";

describe("youTubeVideoId", () => {
  it("reads watch, live, short and embed links", () => {
    for (const url of [
      "https://www.youtube.com/watch?v=a1b2c3d4e5f&t=95s",
      "https://youtube.com/live/a1b2c3d4e5f?si=x",
      "https://youtu.be/a1b2c3d4e5f",
      "https://m.youtube.com/embed/a1b2c3d4e5f",
    ]) {
      expect(youTubeVideoId(url)).toBe("a1b2c3d4e5f");
    }
  });

  it("ignores channels, other sites and malformed links", () => {
    for (const url of [
      "https://www.youtube.com/@ClackamasCounty",
      "https://city.zoom.us/rec/share/abc",
      "https://www.youtube.com/watch?v=short",
      "not a url",
    ]) {
      expect(youTubeVideoId(url)).toBe(null);
    }
  });
});

describe("withYouTubeId", () => {
  it("adds the ID beside the plugin's own extras, for recordings only", () => {
    const plugin = '{"clackamas-county":{"youtubeId":"a1b2c3d4e5f"}}';
    const url = "https://www.youtube.com/watch?v=a1b2c3d4e5f";
    expect(JSON.parse(withYouTubeId(plugin, "video", url))).toStrictEqual({
      "clackamas-county": { youtubeId: "a1b2c3d4e5f" },
      youtubeId: "a1b2c3d4e5f",
    });
    expect(withYouTubeId("{}", "agenda", url)).toBe("{}");
  });
});
