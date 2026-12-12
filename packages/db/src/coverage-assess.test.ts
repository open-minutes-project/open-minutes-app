import { describe, expect, test } from "vitest";

import {
  assessMeeting,
  summarizeCoverage,
  type CoverageMeetingInput,
  type CoverageRule,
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
    timeZone: "America/Los_Angeles",
    closed: false,
    localDate: "2026-12-03",
    types: [],
    ...overrides,
  };
}

/**
 * A rule with defaults a test doesn't care about.
 * @param overrides Fields to set.
 * @returns The rule.
 */
function rule(overrides: Partial<CoverageRule>): CoverageRule {
  return {
    id: 1,
    types: ["minutes", "audio", "video"],
    level: "required",
    dueDays: 21,
    online: false,
    jurisdictionClassification: null,
    citation: "ORS 192.650",
    sourceUrl: null,
    evidenceUrl: null,
    note: null,
    validFrom: null,
    validTo: null,
    ...overrides,
  };
}

const later = "2027-02-01T00:00:00Z";

describe("assessMeeting defaults", () => {
  test("expects every kind of record for a held meeting", () => {
    const cells = assessMeeting(
      meeting({ types: ["agenda", "video"] }),
      [],
      "county",
      later,
    );
    expect(cells.agenda.state).toBe("present");
    expect(cells.recording.state).toBe("present");
    expect(cells.packet).toEqual({
      state: "missing",
      level: "expected",
      ruleId: null,
      dueAt: null,
    });
    expect(cells.minutes.state).toBe("missing");
  });

  test("gives minutes and recordings time before calling them missing", () => {
    const cells = assessMeeting(
      meeting(),
      [],
      "county",
      "2026-12-06T00:00:00Z",
    );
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
  test("expects nothing of cancelled meetings or executive sessions", () => {
    for (const m of [
      meeting({ status: "cancelled" }),
      meeting({ status: "rescheduled" }),
      meeting({ closed: true }),
    ]) {
      const cells = assessMeeting(m, [], "county", later);
      expect(Object.values(cells).map((c) => c.state)).toEqual(
        Array.from({ length: 4 }, () => "not_expected"),
      );
    }
  });

  test("still shows records a cancelled meeting has", () => {
    const cells = assessMeeting(
      meeting({ status: "cancelled", types: ["agenda"] }),
      [],
      "county",
      later,
    );
    expect(cells.agenda.state).toBe("present");
  });
});

describe("assessMeeting rules", () => {
  test("marks a missing record required when the law's rule is unmet", () => {
    const cells = assessMeeting(meeting(), [rule({})], "county", later);
    expect(cells.minutes).toMatchObject({ level: "required", ruleId: 1 });
    expect(cells.recording).toMatchObject({ level: "required", ruleId: 1 });
  });

  test("a recording meets the law, so missing minutes are only expected", () => {
    const cells = assessMeeting(
      meeting({ types: ["video"] }),
      [rule({})],
      "county",
      later,
    );
    expect(cells.minutes).toMatchObject({
      state: "missing",
      level: "expected",
    });
  });

  test("applies rules only to their kind of jurisdiction and dates", () => {
    const schoolVideo = rule({
      id: 3,
      types: ["video", "audio"],
      dueDays: 7,
      jurisdictionClassification: "school_district",
      validFrom: "2025-01-01",
    });
    const level = (
      m: CoverageMeetingInput,
      kind: "county" | "school_district",
    ) => assessMeeting(m, [schoolVideo], kind, later).recording.level;
    expect(level(meeting(), "school_district")).toBe("required");
    expect(level(meeting(), "county")).toBe("expected");
    expect(level(meeting({ localDate: "2024-12-31" }), "school_district")).toBe(
      "expected",
    );
  });

  test("a voluntary rule turns off the default expectation", () => {
    const cells = assessMeeting(
      meeting(),
      [rule({ types: ["packet"], level: "voluntary" })],
      "county",
      later,
    );
    expect(cells.packet.state).toBe("not_expected");
  });
});

describe("summarizeCoverage", () => {
  test("counts each state and the share present of those due", () => {
    const rows = [
      meeting({ types: ["agenda", "minutes"] }),
      meeting({ types: ["agenda"] }),
      meeting({ status: "cancelled" }),
    ].map((m) => assessMeeting(m, [rule({})], "county", later));
    const summary = summarizeCoverage(rows);
    expect(summary.agenda).toMatchObject({ present: 2, percent: 100 });
    expect(summary.minutes).toEqual({
      present: 1,
      missing: 1,
      requiredMissing: 1,
      pending: 0,
      notExpected: 1,
      percent: 50,
    });
    expect(summarizeCoverage([]).packet.percent).toBeNull();
  });
});
