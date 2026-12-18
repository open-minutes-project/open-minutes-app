import { expect, test } from "vitest";

import {
  cronRunsInNextDay,
  IMPORT_CRON,
  LINK_CHECK_CRON,
  nextCronRun,
  nextScheduleRun,
  SCHEDULES,
} from "./index.ts";

test("finds a daily cron's next run after a moment, in UTC", () => {
  expect(
    nextCronRun(IMPORT_CRON, new Date("2026-12-18T05:10:00Z")).toISOString(),
  ).toBe("2026-12-18T12:00:00.000Z");
  expect(
    nextCronRun(IMPORT_CRON, new Date("2026-12-18T18:00:00Z")).toISOString(),
  ).toBe("2026-12-19T00:00:00.000Z");
  expect(
    nextCronRun(
      LINK_CHECK_CRON,
      new Date("2026-12-18T05:30:00Z"),
    ).toISOString(),
  ).toBe("2026-12-18T06:30:00.000Z");
});

test("a schedule with two crons runs at the sooner of them", () => {
  expect(
    nextScheduleRun(
      [IMPORT_CRON, LINK_CHECK_CRON],
      new Date("2026-12-18T11:45:00Z"),
    ),
  ).toBe("2026-12-18T12:00:00.000Z");
});

test("lists the runs in the next day", () => {
  expect(
    cronRunsInNextDay(IMPORT_CRON, new Date("2026-12-18T05:00:00Z")),
  ).toEqual([
    "2026-12-18T12:00:00.000Z",
    "2026-12-18T18:00:00.000Z",
    "2026-12-19T00:00:00.000Z",
    "2026-12-19T04:00:00.000Z",
  ]);
});

test("refuses a cron it can't read rather than guess", () => {
  expect(() => nextCronRun("*/5 * * * *", new Date())).toThrow(/Unsupported/u);
  expect(() => nextCronRun("0 0 * * 1", new Date())).toThrow(/Unsupported/u);
});

test("every schedule has a cron and a unique key", () => {
  expect(new Set(SCHEDULES.map((s) => s.key)).size).toBe(SCHEDULES.length);
  for (const s of SCHEDULES) expect(s.crons.length).toBeGreaterThan(0);
});
