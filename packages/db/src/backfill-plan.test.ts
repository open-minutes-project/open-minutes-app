import { describe, expect, it } from "vitest";

import {
  addDays,
  advanceBackfill,
  backfillChunk,
  backfillProgress,
  type BackfillPosition,
  type ChunkOutcome,
} from "./backfill-plan.ts";

const start: BackfillPosition = {
  range_from: "2015-01-01",
  cursor: "2024-12-31",
  chunk_days: 90,
  status: "active",
  failures: 0,
};

const ok: ChunkOutcome = {
  status: "succeeded",
  meetingsDeferred: 0,
  meetingsCreated: 4,
  meetingsUpdated: 1,
  meetingsFailed: 0,
  error: null,
  durationMs: 300_000,
  budgetMs: 600_000,
};

describe("backfillChunk", () => {
  it("ends at the cursor and covers chunk_days", () => {
    expect(backfillChunk(start)).toStrictEqual({
      from: "2024-10-03",
      to: "2024-12-31",
    });
  });

  it("never starts before the range", () => {
    expect(backfillChunk({ ...start, cursor: "2015-02-01" })).toStrictEqual({
      from: "2015-01-01",
      to: "2015-02-01",
    });
  });

  it("has nothing left once the cursor passes the start", () => {
    expect(backfillChunk({ ...start, cursor: "2014-12-31" })).toBeUndefined();
  });
});

const chunk = { from: "2024-10-03", to: "2024-12-31" };

describe("advanceBackfill after a good chunk", () => {
  it("moves the cursor to the day before the chunk", () => {
    const next = advanceBackfill(start, chunk, ok);
    expect(next).toMatchObject({
      cursor: "2024-10-02",
      chunk_days: 90,
      status: "active",
      chunksDone: 1,
      meetingsCreated: 4,
      finished: false,
    });
  });

  it("doubles the chunk after a quick run, up to a year", () => {
    const quick = { ...ok, durationMs: 1000 };
    expect(advanceBackfill(start, chunk, quick).chunk_days).toBe(180);
    expect(
      advanceBackfill({ ...start, chunk_days: 300 }, chunk, quick).chunk_days,
    ).toBe(365);
  });
});

describe("advanceBackfill after a problem", () => {
  it("halves the chunk and keeps the cursor when time runs out", () => {
    const next = advanceBackfill(start, chunk, {
      ...ok,
      status: "partial",
      meetingsDeferred: 3,
    });
    expect(next).toMatchObject({
      cursor: "2024-12-31",
      chunk_days: 45,
      status: "active",
      chunksDone: 0,
    });
  });

  it("fails when a single day doesn't fit", () => {
    const next = advanceBackfill(
      { ...start, chunk_days: 1 },
      { from: "2024-12-31", to: "2024-12-31" },
      { ...ok, status: "partial", meetingsDeferred: 1 },
    );
    expect(next).toMatchObject({ status: "failed", finished: true });
    expect(next.last_error).toContain("2024-12-31");
  });

  it("retries a chunk that failed to list, then fails", () => {
    const failed = { ...ok, status: "failed" as const, error: "HTTP 503" };
    const once = advanceBackfill(start, chunk, failed);
    expect(once).toMatchObject({
      cursor: "2024-12-31",
      failures: 1,
      status: "active",
      last_error: "HTTP 503",
    });
    const third = advanceBackfill({ ...start, failures: 2 }, chunk, failed);
    expect(third).toMatchObject({ status: "failed", finished: true });
  });
});

describe("advanceBackfill to the end", () => {
  it("keeps going past meetings that failed, noting the error", () => {
    const next = advanceBackfill(start, chunk, {
      ...ok,
      status: "partial",
      meetingsFailed: 1,
      error: "bad agenda",
    });
    expect(next).toMatchObject({
      cursor: "2024-10-02",
      meetingsFailed: 1,
      last_error: "bad agenda",
    });
  });

  it("is done after the last chunk", () => {
    const next = advanceBackfill(
      { ...start, cursor: "2015-02-01" },
      { from: "2015-01-01", to: "2015-02-01" },
      ok,
    );
    expect(next).toMatchObject({
      cursor: "2014-12-31",
      status: "done",
      finished: true,
    });
  });
});

describe("backfillProgress", () => {
  const range = { range_from: "2024-01-01", range_to: "2024-12-31" };

  it("is 0 before the first chunk and 1 when done", () => {
    expect(backfillProgress({ ...range, cursor: "2024-12-31" })).toBe(0);
    expect(backfillProgress({ ...range, cursor: "2023-12-31" })).toBe(1);
  });

  it("counts the days imported", () => {
    // July 2 to December 31 are done: 183 of 366 days.
    expect(
      backfillProgress({ ...range, cursor: addDays("2024-07-02", -1) }),
    ).toBeCloseTo(183 / 366, 5);
  });
});
