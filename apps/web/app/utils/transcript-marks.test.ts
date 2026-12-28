import { describe, expect, test } from "vitest";

import { transcriptMarks } from "./transcript-marks.ts";

const MINUTE = 60_000;

/**
 * Paragraphs that start every so often.
 * @param minutes How long the transcript is.
 * @returns A paragraph for each ten minutes.
 */
function every10(minutes: number): { start: number }[] {
  return Array.from({ length: minutes / 10 + 1 }, (_, i) => ({
    start: i * 10 * MINUTE,
  }));
}

describe("transcriptMarks", () => {
  test("marks clock times without agenda times", () => {
    expect(transcriptMarks(every10(60))).toEqual([
      { label: "15:00", start: 20 * MINUTE },
      { label: "30:00", start: 30 * MINUTE },
      { label: "45:00", start: 50 * MINUTE },
      { label: "1:00:00", start: 60 * MINUTE },
    ]);
    expect(transcriptMarks(every10(20))).toEqual([]);
  });

  test("names agenda items, with clock times only where none starts", () => {
    const items = [
      { title: "Budget", offset: 32 * MINUTE, passage: 40 * MINUTE },
      { title: "Roll call", offset: 2 * MINUTE, passage: 10 * MINUTE },
    ];
    expect(transcriptMarks(every10(60), items)).toEqual([
      { label: "2:00", start: 10 * MINUTE, title: "Roll call" },
      { label: "15:00", start: 20 * MINUTE },
      { label: "32:00", start: 40 * MINUTE, title: "Budget" },
      { label: "45:00", start: 50 * MINUTE },
      { label: "1:00:00", start: 60 * MINUTE },
    ]);
  });

  test("names a single item in a short transcript", () => {
    const items = [{ title: "Budget", offset: MINUTE, passage: 10 * MINUTE }];
    expect(transcriptMarks(every10(10), items)).toHaveLength(1);
  });
});
