import { describe, expect, test } from "vitest";

import { contentsOf, meetingViews } from "./meeting-views.ts";

const none = { transcripts: 0, items: 0, agenda: false, records: 0 };

describe("meetingViews", () => {
  test("opens the transcript when there is one", () => {
    const { views, first } = meetingViews({
      transcripts: 1,
      items: 14,
      agenda: true,
      records: 2,
    });
    expect(first).toBe("transcript");
    expect(views).toEqual([
      { name: "transcript", label: "Transcript" },
      { name: "agenda", label: "Agenda", count: 14 },
      { name: "records", label: "Records", count: 2 },
    ]);
  });

  test("without a transcript, opens agenda items, or else records", () => {
    const agenda = { ...none, items: 3, agenda: true, records: 1 };
    expect(meetingViews(agenda).first).toBe("agenda");
    // Only the agenda's document: it's among the records too.
    const unread = { ...none, agenda: true, records: 1 };
    expect(meetingViews(unread).first).toBe("records");
  });

  test("leaves out views with nothing in them", () => {
    expect(meetingViews(none)).toEqual({ views: [], first: null });
    expect(meetingViews({ ...none, records: 1 }).views).toHaveLength(1);
  });
});

test("contentsOf lists what the page has", () => {
  const all = { transcripts: 1, items: 14, agenda: true, records: 2 };
  expect(contentsOf(meetingViews(all).views)).toBe(
    "Transcript, agenda and records of the ",
  );
  expect(contentsOf(meetingViews({ ...none, records: 1 }).views)).toBe(
    "Records of the ",
  );
  expect(contentsOf([])).toBe("");
});
