import { describe, expect, test } from "vitest";

import {
  assessMeeting,
  summarizeCoverage,
  type CoverageMeetingInput,
} from "./coverage-assess.ts";

/**
 * A meeting on 3 December 2026 with defaults a test doesn't care about.
 * @param overrides Fields to set.
 * @returns The meeting.
 */
function meeting(
  overrides: Partial<CoverageMeetingInput> = {},
): CoverageMeetingInput {
  return {
    id: "meeting_1",
    title: "Business Meeting",
    status: "held",
    startAt: "2026-12-03T18:00:00Z",
    startTimeUnknown: false,
    timeZone: "America/Los_Angeles",
    closed: false,
    localDate: "2026-12-03",
    types: [],
    ...overrides,
  };
}

const later = "2027-02-01T00:00:00Z";

describe("assessMeeting defaults", () => {
  test("expects every kind of record for a held meeting", () => {
    const cells = assessMeeting(meeting({ types: ["agenda", "video"] }), later);
    expect(cells.agenda.state).toBe("present");
    expect(cells.recording.state).toBe("present");
    expect(cells.packet).toEqual({
      state: "missing",
      dueAt: null,
    });
    expect(cells.minutes.state).toBe("missing");
  });

  test("gives minutes and recordings time before calling them missing", () => {
    const cells = assessMeeting(meeting(), "2026-12-06T00:00:00Z");
    expect(cells.agenda.state).toBe("missing");
    expect(cells.minutes).toMatchObject({
      state: "pending",
      dueAt: "2026-12-24T18:00:00.000Z",
    });
    expect(cells.recording).toMatchObject({
      state: "pending",
      dueAt: "2026-12-10T18:00:00.000Z",
    });
  });
});

describe("assessMeeting exclusions", () => {
  test("expects nothing of cancelled meetings or closed sessions", () => {
    for (const m of [
      meeting({ status: "cancelled" }),
      meeting({ status: "rescheduled" }),
      meeting({ closed: true }),
    ]) {
      const cells = assessMeeting(m, later);
      expect(Object.values(cells).map((c) => c.state)).toEqual(
        Array.from({ length: 4 }, () => "not_expected"),
      );
    }
  });

  test("still shows records a cancelled meeting has", () => {
    const cells = assessMeeting(
      meeting({ status: "cancelled", types: ["agenda"] }),
      later,
    );
    expect(cells.agenda.state).toBe("present");
  });
});

describe("summarizeCoverage", () => {
  test("counts each state and the share present of those due", () => {
    const rows = [
      meeting({ types: ["agenda", "minutes"] }),
      meeting({ types: ["agenda"] }),
      meeting({ status: "cancelled" }),
    ].map((m) => assessMeeting(m, later));
    const summary = summarizeCoverage(rows);
    expect(summary.agenda).toMatchObject({ present: 2, percent: 100 });
    expect(summary.minutes).toEqual({
      present: 1,
      missing: 1,
      pending: 0,
      notExpected: 1,
      percent: 50,
    });
    expect(summarizeCoverage([]).packet.percent).toBeNull();
  });
});
