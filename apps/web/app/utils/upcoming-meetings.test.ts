import { describe, expect, it } from "vitest";

import { sortUpcoming } from "./upcoming-meetings.ts";

const off = { id: "off", status: "cancelled" } as const;
const moved = { id: "moved", status: "rescheduled" } as const;
const on = { id: "on", status: "scheduled" } as const;
const after = { id: "after", status: "cancelled" } as const;

describe("sortUpcoming", () => {
  it("leads with the next meeting going ahead, not a cancelled one", () => {
    expect(sortUpcoming([off, moved, on, after])).toEqual({
      next: on,
      goingAhead: true,
      calledOff: [off, moved],
      later: [after],
    });
  });

  it("leads with the cancelled one when none is going ahead", () => {
    expect(sortUpcoming([off, moved])).toEqual({
      next: off,
      goingAhead: false,
      calledOff: [moved],
      later: [],
    });
  });

  it("has no next meeting when nothing is scheduled", () => {
    expect(sortUpcoming([]).next).toBeNull();
  });
});
