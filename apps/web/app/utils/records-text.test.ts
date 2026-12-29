import { describe, expect, it } from "vitest";

import { recordsText } from "./records-text.ts";

describe("recordsText", () => {
  it("leads with the transcript, and leaves out attachments", () => {
    expect(
      recordsText({
        transcript: "machine",
        artifactTypes: ["agenda", "attachment", "transcript", "video"],
      }),
    ).toEqual(["Computer transcript, agenda, video"]);
  });

  it("says apart that a transcript is on its way", () => {
    expect(
      recordsText({ transcript: "waiting", artifactTypes: ["video"] }),
    ).toEqual(["Video", "Waiting to be transcribed"]);
  });

  it("is empty when nothing was found", () => {
    expect(
      recordsText({ transcript: "no_recording", artifactTypes: [] }),
    ).toEqual([]);
  });
});
