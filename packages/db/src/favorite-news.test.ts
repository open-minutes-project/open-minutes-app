import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";

import { addFavorite, listFavoriteNews, type Db } from "./index.ts";
import type { ArtifactType } from "./schema.ts";
import { createTestDatabase, type TestDatabase } from "./testing.ts";

const now = "2030-01-15T20:00:00.000Z";
const today = "2030-01-15T18:00:00.000Z";
const county = "jurisdiction_01m9nvzyrmf25txmqrqmgdywqe";
const alder = "body_01m9p0000000000000000000f1";
const birch = "body_01m9p0000000000000000000f2";
const other = "body_01m9p0000000000000000000f3";

let testDb: TestDatabase;
let db: Db;
let made = 0;

/**
 * Makes the end of an ID.
 * @returns Eight digits, different each time.
 */
const nextId = () => String(++made).padStart(8, "0");

/**
 * Adds a meeting.
 * @param startAt When it starts.
 * @param foundAt When the site found it.
 * @param bodies The bodies meeting.
 * @param status Its status.
 * @returns Its ID.
 */
async function addMeeting(
  startAt: string,
  foundAt: string,
  bodies = [alder],
  status: "scheduled" | "cancelled" = "scheduled",
): Promise<string> {
  const id = `meeting_01m9p0000000000000${nextId()}`;
  await db
    .insertInto("meeting")
    .values({
      id,
      title: `Meeting ${id}`,
      status,
      start_at: startAt,
      time_zone: "America/Los_Angeles",
      created_at: foundAt,
    })
    .execute();
  await db
    .insertInto("meeting_body")
    .values(
      bodies.map((body_id, position) => ({
        meeting_id: id,
        body_id,
        position,
      })),
    )
    .execute();
  return id;
}

/**
 * Adds a record.
 * @param meeting Its meeting.
 * @param type What it is.
 * @param foundAt When the site found it.
 * @returns Nothing.
 */
async function addRecord(
  meeting: string,
  type: ArtifactType,
  foundAt: string,
): Promise<void> {
  await db
    .insertInto("artifact")
    .values({
      id: `artifact_01m9p0000000000000${nextId()}`,
      meeting_id: meeting,
      type,
      origin: type === "transcript" ? "machine" : null,
      created_at: foundAt,
    })
    .execute();
}

/**
 * The page's news in brief.
 * @returns Each day's date, and each entry's meeting and kinds.
 */
async function news() {
  const { days } = await listFavoriteNews(db, "reader", now);
  return days.map(({ date, bodies }) => ({
    date,
    entries: bodies.flatMap((b) =>
      b.entries.map((e) => [e.meeting.id, ...e.items.map((i) => i.kind)]),
    ),
  }));
}

beforeAll(async () => {
  testDb = await createTestDatabase();
  db = testDb.db;
  await db
    .insertInto("body")
    .values(
      [alder, birch, other].map((id) => ({
        id,
        name: `Board ${id.slice(-1)}`,
        jurisdiction_id: county,
        classification: "board" as const,
      })),
    )
    .execute();
  await db
    .insertInto("auth_user")
    .values({
      id: "reader",
      name: "reader",
      email: "reader@example.org",
      image: null,
      suspended_at: null,
      suspended_reason: null,
      contributor_request: null,
      contributor_requested_at: null,
      created_at: now,
      updated_at: now,
    })
    .execute();
  await addFavorite(db, "reader", alder);
  await addFavorite(db, "reader", birch);
});

beforeEach(async () => {
  // A meeting that no body held is never found.
  await db
    .deleteFrom("meeting_body")
    .where("body_id", "in", [alder, birch, other])
    .execute();
});

afterAll(async () => {
  await testDb.dispose();
});

test("old meetings found lately are left out, and late minutes aren't", async () => {
  await addMeeting("2028-01-10T18:00:00Z", today);
  const recent = await addMeeting(
    "2029-11-16T18:00:00Z",
    "2029-11-01T00:00:00.000Z",
  );
  await addRecord(recent, "minutes", today);
  const old = await addMeeting(
    "2029-09-10T18:00:00Z",
    "2029-09-01T00:00:00.000Z",
  );
  await addRecord(old, "minutes", today);
  expect(await news()).toEqual([
    { date: "2030-01-15", entries: [[recent, "minutes"]] },
  ]);
});

test("a joint meeting appears once, with everything found that day", async () => {
  const joint = await addMeeting("2030-02-01T18:00:00Z", today, [
    other,
    birch,
    alder,
  ]);
  await addRecord(joint, "packet", today);
  await addRecord(joint, "agenda", today);
  await addRecord(joint, "agenda", "2030-01-15T19:00:00.000Z");
  await addRecord(joint, "attachment", today);
  const { days } = await listFavoriteNews(db, "reader", now);
  expect(await news()).toEqual([
    { date: "2030-01-15", entries: [[joint, "meeting", "agenda", "packet"]] },
  ]);
  expect(days[0]!.bodies[0]!.body.id).toBe(birch);
  // The latest of the two agendas.
  expect(days[0]!.bodies[0]!.entries[0]!.items[1]!.foundAt).toBe(
    "2030-01-15T19:00:00.000Z",
  );
});

test("days follow the meeting's time zone, newest first, for 30 days", async () => {
  const meeting = await addMeeting(
    "2030-02-01T18:00:00Z",
    "2030-01-15T07:30:00.000Z",
    [alder],
    "cancelled",
  );
  await addRecord(meeting, "agenda", today);
  await addMeeting("2030-02-02T18:00:00Z", "2029-12-15T00:00:00.000Z");
  await addMeeting("2030-02-03T18:00:00Z", today, [other]);
  expect(await news()).toEqual([
    { date: "2030-01-15", entries: [[meeting, "agenda"]] },
    { date: "2030-01-14", entries: [[meeting, "meeting"]] },
  ]);
  const { days } = await listFavoriteNews(db, "reader", now);
  expect(days[0]!.bodies[0]!.entries[0]!.meeting.status).toBe("cancelled");
});

test("a body's sixth meeting in a day and later ones are counted", async () => {
  for (let i = 0; i < 7; i++) {
    // oxlint-disable-next-line no-await-in-loop -- IDs follow the order added
    await addMeeting(`2030-02-0${i + 1}T18:00:00Z`, today);
  }
  await addMeeting("2030-02-01T18:00:00Z", today, [birch]);
  const { days, cut } = await listFavoriteNews(db, "reader", now);
  expect(cut).toBe(false);
  expect(
    days[0]!.bodies.map((b) => [b.body.id, b.entries.length, b.more?.count]),
  ).toEqual(
    expect.arrayContaining([
      [alder, 5, 2],
      [birch, 1, undefined],
    ]),
  );
});

test("nobody else's favorites are used", async () => {
  await addMeeting("2030-02-01T18:00:00Z", today);
  expect(await listFavoriteNews(db, "someone", now)).toEqual({
    days: [],
    cut: false,
  });
});
