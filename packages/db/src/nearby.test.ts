import { sql } from "kysely";
import { afterAll, beforeAll, expect, test } from "vitest";

import { directoryWords } from "./directory-text.ts";
import { findNearby } from "./nearby.ts";
import { createTestDatabase, type TestDatabase } from "./testing.ts";

let testDb: TestDatabase;

const clackamas = "jurisdiction_01m9nvzyrmf25txmqrqmgdywqe";
const happyValley = "jurisdiction_01m9nvzyrnf25txmrzxhw4x8wk";
const jointMeeting = "meeting_01m9nx1hnafqv8dves3c34zq0m";

beforeAll(async () => {
  testDb = await createTestDatabase();
  const { db } = testDb;
  const entries = [
    ["173610", "COUNTY OF CLACKAMAS", "county", "or", "005", clackamas],
    ["133206", "CITY OF HAPPY VALLEY", "city", "or", "005", happyValley],
    ["100001", "CITY OF OREGON CITY", "city", "or", "005", null],
    ["100002", "CITY OF EUGENE", "city", "or", "039", null],
    ["100003", "CITY OF HAPPY VALLEY", "city", "tx", "005", null],
    ["100004", "HAPPY VALLEY FIRE DISTRICT", "special_district", "or", "039"],
  ] as const;
  await db
    .insertInto("jurisdiction_directory")
    .values(
      entries.map(([census_id, name, kind, state, fips, local]) => ({
        census_id,
        name,
        kind,
        state,
        county_area: fips === "005" ? "CLACKAMAS" : "LANE",
        county_fips: fips,
        jurisdiction_id: local ?? null,
        active: 1,
        release: 2026,
        words: directoryWords(name),
      })),
    )
    .execute();
  await sql`INSERT INTO directory_search(directory_search) VALUES('rebuild')`.execute(
    db,
  );
});

afterAll(async () => {
  await testDb.dispose();
});

test("a tracked city comes first, then others in its county", async () => {
  const near = await findNearby(testDb.db, {
    state: "or",
    city: "Happy Valley",
  });
  expect(near.scope).toBe("local");
  expect(near.places[0]?.id).toBe(happyValley);
  const names = near.places.map((p) => p.name);
  expect(names).toContain("Clackamas County");
  // Placed by its division, having no listing here.
  expect(names).toContain("North Clackamas School District");
  expect(names).not.toContain("Multnomah County");
});

test("an untracked city still finds its county's places", async () => {
  const near = await findNearby(testDb.db, {
    state: "or",
    city: "Oregon City",
  });
  expect(near.scope).toBe("local");
  expect(near.places.map((p) => p.id)).toContain(clackamas);
});

test("falls back to the state for other counties and unknown cities", async () => {
  const [state, eugene, unknown] = await Promise.all(
    [null, "Eugene", 'No "Such* Town'].map((city) =>
      findNearby(testDb.db, { state: "or", city }),
    ),
  );
  expect(state?.scope).toBe("state");
  expect(state?.total).toBeGreaterThan(1);
  expect(eugene).toEqual(state);
  expect(unknown).toEqual(state);
});

test("a state with nothing tracked is empty, even for a city named alike", async () => {
  expect(
    await findNearby(testDb.db, { state: "tx", city: "Happy Valley" }),
  ).toEqual({ scope: "state", total: 0, places: [], upcoming: [], recent: [] });
});

test("lists a joint meeting once, on the right side of now", async () => {
  const near = { state: "or", city: "Happy Valley" };
  const before = await findNearby(testDb.db, near, "2026-12-03T00:00:00Z");
  const joint = before.upcoming.filter((m) => m.id === jointMeeting);
  expect(joint).toEqual([
    expect.objectContaining({
      body: "Board of County Commissioners",
      place: "Clackamas County",
      startAt: "2026-12-03T18:00:00Z",
    }),
  ]);
  const after = await findNearby(testDb.db, near, "2026-12-04T00:00:00Z");
  expect(after.upcoming.map((m) => m.id)).not.toContain(jointMeeting);
  expect(after.recent.map((m) => m.id)).toContain(jointMeeting);
});

test("leaves cancelled meetings out of the recent ones", async () => {
  const { db } = testDb;
  const setStatus = (status: "cancelled" | "held") =>
    db
      .updateTable("meeting")
      .set({ status })
      .where("id", "=", jointMeeting)
      .execute();
  await setStatus("cancelled");
  const near = await findNearby(
    db,
    { state: "or", city: null },
    "2026-12-04T00:00:00Z",
  );
  await setStatus("held");
  expect(near.recent.map((m) => m.id)).not.toContain(jointMeeting);
});
