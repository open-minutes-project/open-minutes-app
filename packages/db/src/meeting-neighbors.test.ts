import { afterAll, beforeAll, expect, test } from "vitest";

import { getMeetingNeighbors, type Db } from "./index.ts";
import { createTestDatabase } from "./testing.ts";

let db: Db;
let dispose: () => Promise<void>;

const council = "body_01m9nvzyrnf25txmv53yycr8b6";

/** Status by day, in January 2031. */
const days = {
  "06": "held",
  "13": "cancelled",
  "20": "cancelled",
  "22": "rescheduled",
  "27": "scheduled",
} as const;

const id = (day: string) => `meeting_0${day}`;
const at = (day: string) => `2031-01-${day}T18:00:00Z`;

beforeAll(async () => {
  ({ db, dispose } = await createTestDatabase());
  await db
    .insertInto("meeting")
    .values(
      Object.entries(days).map(([day, status]) => ({
        id: id(day),
        title: `City Council - Jan ${day} 2031`,
        status,
        start_at: at(day),
        time_zone: "America/Los_Angeles",
      })),
    )
    .execute();
  await db
    .insertInto("meeting_body")
    .values(
      Object.keys(days).map((day) => ({
        meeting_id: id(day),
        body_id: council,
        position: 0,
      })),
    )
    .execute();
});

afterAll(async () => {
  await dispose();
});

test("finds the meetings either side, skipping any not held", async () => {
  const { previous, next } = await getMeetingNeighbors(db, council, at("20"));
  expect(previous).toEqual({
    id: id("06"),
    title: "City Council - Jan 06 2031",
    displayTitle: "City Council",
    startAt: at("06"),
    timeZone: "America/Los_Angeles",
  });
  expect(next?.id).toBe(id("27"));
});

test("has none after a body's last meeting, or for an unknown body", async () => {
  const last = await getMeetingNeighbors(db, council, at("27"));
  expect(last.next).toBeNull();
  const unknown = await getMeetingNeighbors(db, "body_unknown", at("20"));
  expect(unknown).toEqual({ previous: null, next: null });
});
