import { describe, expect, it } from "vitest";

import {
  meetingStatusDisplay,
  transcriptStatusDisplay,
} from "./status-looks.ts";

describe("meeting status", () => {
  it("leaves the usual states out of lists", () => {
    expect(meetingStatusDisplay("held", true, "list")).toBeNull();
    expect(meetingStatusDisplay("scheduled", false, "list")).toBeNull();
  });

  it("says them in plain text on the meeting's page", () => {
    expect(meetingStatusDisplay("held", true, "page")).toEqual({
      label: "Held",
      look: "plain",
    });
    expect(meetingStatusDisplay("scheduled", false, "page")).toEqual({
      label: "Scheduled",
      look: "plain",
    });
  });

  it.each(["list", "page"] as const)("tags exceptions on a %s", (place) => {
    expect(meetingStatusDisplay("scheduled", true, place)).toEqual({
      label: "Not confirmed as held",
      look: "gray",
    });
    expect(meetingStatusDisplay("cancelled", false, place)?.look).toBe("red");
    expect(meetingStatusDisplay("rescheduled", true, place)?.look).toBe("blue");
  });
});

describe("transcript status", () => {
  it("shows a transcript in plain text wherever it came from", () => {
    for (const status of ["official", "captions", "machine"] as const) {
      expect(transcriptStatusDisplay(status, "list")?.look).toBe("plain");
      expect(transcriptStatusDisplay(status, "page")?.look).toBe("plain");
    }
  });

  it("mutes a wait in lists, and leaves it to the sentence on the page", () => {
    expect(transcriptStatusDisplay("waiting", "list")?.look).toBe("muted");
    expect(transcriptStatusDisplay("waiting", "page")).toBeNull();
  });

  it("leaves out states that say there's nothing to read", () => {
    for (const status of ["no_recording", "upcoming", "not_held"] as const) {
      expect(transcriptStatusDisplay(status, "list")).toBeNull();
      expect(transcriptStatusDisplay(status, "page")).toBeNull();
    }
  });
});
