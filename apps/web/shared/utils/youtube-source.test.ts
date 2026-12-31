import { expect, test } from "vitest";

import { youtubeSourceUrl } from "./youtube-source.ts";

test("links to a channel or a playlist", () => {
  expect(youtubeSourceUrl("UC0123456789abcdefghij_-")).toBe(
    "https://www.youtube.com/channel/UC0123456789abcdefghij_-",
  );
  expect(youtubeSourceUrl("PL0123456789abcdef")).toBe(
    "https://www.youtube.com/playlist?list=PL0123456789abcdef",
  );
});
