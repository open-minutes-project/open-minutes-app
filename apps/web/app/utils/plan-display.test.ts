import type { PlanPreview } from "@pma/db";
import { describe, expect, it } from "vitest";

import {
  planFields,
  planNotes,
  planTitle,
  planValue,
  targetContext,
} from "./plan-display.ts";

const meeting = {
  id: "meeting_1",
  label: "Meeting: Board of Commissioners",
  name: "Board of Commissioners",
  version: "a",
  meeting: {
    bodyName: "Board of Commissioners",
    placeName: "Clackamas County",
    startAt: "2010-12-10T07:29:00.000Z",
    timeZone: "America/Los_Angeles",
  },
};

/**
 * A meeting edit, with some parts changed.
 * @param parts The parts.
 * @returns The step.
 */
function step(parts: Partial<PlanPreview> = {}): PlanPreview {
  return {
    tool: "update_meeting",
    title: "Edit a meeting",
    targets: [meeting],
    fields: [{ name: "time", before: "23:29", after: "09:30" }],
    public: true,
    jobs: null,
    irreversible: null,
    cost: null,
    note: "Stays in history.",
    ...parts,
  };
}

const source = step({ tool: "update_source", title: "Edit a source" });

describe("planTitle", () => {
  it("counts changes of one kind and joins different ones", () => {
    expect(planTitle([step()])).toBe("Edit a meeting");
    expect(planTitle([step(), step(), step()])).toBe("Edit 3 meetings");
    expect(planTitle([step(), source, step()])).toBe(
      "Edit 2 meetings and edit a source",
    );
    expect(planTitle([source, source])).toBe("Edit a source (2 times)");
  });
});

describe("planFields", () => {
  it("puts short values side by side and stacks long ones", () => {
    expect(planFields(step(), "en-US")).toEqual([
      {
        label: "Start time",
        before: "11:29 PM",
        after: "9:30 AM",
        short: true,
      },
    ]);
    const fields = [
      { name: "description", before: null, after: "a".repeat(80) },
    ];
    expect(planFields(step({ fields }), "en-US")).toMatchObject([
      { label: "Description", before: "(none)", short: false },
    ]);
  });

  it("leaves out only IDs of records the step already names", () => {
    const fields = [
      { name: "meetingId", after: "meeting_1" },
      { name: "links", after: ["meeting_1", "meeting_2"] },
      { name: "parentId", before: null, after: "meeting_1" },
    ];
    expect(planFields(step({ fields }), "en-US").map((f) => f.label)).toEqual([
      "Links",
      "Parent body",
    ]);
  });

  it("writes dates, codes and midnight in words", () => {
    expect(planValue("endDate", "2026-12-03", "en-US")).toBe(
      "December 3, 2026",
    );
    expect(planValue("time", "00:00", "en-US")).toBe("12:00 AM");
    expect(planValue("status", "cancelled", "en-US")).toBe("Cancelled");
    expect(planValue("closed", false, "en-US")).toBe("No");
  });
});

describe("targetContext", () => {
  it("says whose meeting it is and its local date, without repeating", () => {
    expect(targetContext(meeting, "en-US")).toBe(
      "Clackamas County, December 9, 2010",
    );
    expect(targetContext({ ...meeting, name: "Joint Meeting" }, "en-US")).toBe(
      "Board of Commissioners, Clackamas County, December 9, 2010",
    );
  });
});

describe("planNotes", () => {
  it("says a note once only when every step has it", () => {
    const gone = step({ irreversible: "It's deleted.", note: null });
    expect(planNotes([step(), gone])).toEqual({
      shared: [{ text: "Visitors will see these changes." }],
      own: [
        [{ text: "Stays in history." }],
        [{ lead: "Can't be undone:", text: "It's deleted." }],
      ],
    });
  });
});
