import { expect, it } from "vitest";

import {
  readYoutubeEvent,
  youtubeCommand,
  youtubeEmbedUrl,
} from "./youtube-player.ts";

it("embeds from the privacy-enhanced host at a whole second", () => {
  const url = new URL(
    youtubeEmbedUrl("WihTFpJ9XLA", 65.9, "https://example.org"),
  );
  expect(url.origin + url.pathname).toBe(
    "https://www.youtube-nocookie.com/embed/WihTFpJ9XLA",
  );
  expect(url.searchParams.get("start")).toBe("65");
  expect(url.searchParams.get("origin")).toBe("https://example.org");
});

it("writes commands and reads the player's events", () => {
  expect(JSON.parse(youtubeCommand("seekTo", [65, true]))).toEqual({
    event: "command",
    func: "seekTo",
    args: [65, true],
  });
  expect(readYoutubeEvent('{"event":"onReady"}')).toBe("ready");
  expect(readYoutubeEvent('{"event":"onError","info":150}')).toBe("error");
  expect(readYoutubeEvent('{"event":"infoDelivery"}')).toBeNull();
  expect(readYoutubeEvent("null")).toBeNull();
  expect(readYoutubeEvent("not json")).toBeNull();
  expect(readYoutubeEvent({ event: "onReady" })).toBeNull();
});
