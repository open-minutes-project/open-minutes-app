import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";

import {
  addFavorite,
  favoriteBodyIds,
  favoriteMeetings,
  listFavorites,
  maxFavorites,
  removeFavorite,
  type Db,
} from "./index.ts";
import { createTestDatabase, type TestDatabase } from "./testing.ts";

const now = "2030-01-15T12:00:00.000Z";
const county = "jurisdiction_01m9nvzyrmf25txmqrqmgdywqe";

/** Bodies the test adds, named so that name order isn't meeting order. */
const alder = "body_01m9p0000000000000000000f1";
const birch = "body_01m9p0000000000000000000f2";
const cedar = "body_01m9p0000000000000000000f3";
const former = "body_01m9p0000000000000000000f4";

/**
 * The ID of one of many bodies.
 * @param n Its number.
 * @returns The ID.
 */
const numbered = (n: number) =>
  `body_01m9p00000000000000000${String(n).padStart(4, "0")}`;

let testDb: TestDatabase;
let db: Db;

/**
 * Adds an account.
 * @param id Its ID.
 * @returns Nothing.
 */
async function addAccount(id: string): Promise<void> {
  await db
    .insertInto("auth_user")
    .values({
      id,
      name: id,
      email: `${id}@example.org`,
      image: null,
      suspended_at: null,
      suspended_reason: null,
      contributor_request: null,
      contributor_requested_at: null,
      created_at: now,
      updated_at: now,
    })
    .execute();
}

/**
 * Adds a meeting.
 * @param id The end of its ID.
 * @param startAt When it starts.
 * @param bodies The bodies meeting.
 * @param status Its status.
 * @returns Its ID.
 */
async function addMeeting(
  id: string,
  startAt: string,
  bodies: string[],
  status: "scheduled" | "held" | "cancelled" = "scheduled",
): Promise<string> {
  const meeting = `meeting_01m9p0000000000000000000${id}`;
  await db
    .insertInto("meeting")
    .values({
      id: meeting,
      title: "Business Meeting",
      status,
      start_at: startAt,
      time_zone: "America/Los_Angeles",
    })
    .execute();
  await db
    .insertInto("meeting_body")
    .values(
      bodies.map((body_id, position) => ({
        meeting_id: meeting,
        body_id,
        position,
      })),
    )
    .execute();
  return meeting;
}

/**
 * Adds two versions of a meeting's minutes, and a file for one agenda item.
 * @param meeting The meeting.
 * @returns Nothing.
 */
async function addMinutes(meeting: string): Promise<void> {
  const artifact = "artifact_01m9p0000000000000000000m1";
  await db
    .insertInto("artifact")
    .values({ id: artifact, meeting_id: meeting, type: "minutes" })
    .execute();
  await db
    .insertInto("artifact_version")
    .values(
      (["draft", "approved"] as const).map((stage, i) => ({
        id: `artifact_version_01m9p0000000000000000000m${i}`,
        artifact_id: artifact,
        source_url: `https://example.org/${stage}.pdf`,
        retrieved_at: `2030-01-1${i}T00:00:00.000Z`,
        stage,
      })),
    )
    .execute();
}

beforeAll(async () => {
  testDb = await createTestDatabase();
  db = testDb.db;
  await db
    .insertInto("body")
    .values(
      (
        [
          [alder, "Alder Board", null],
          [birch, "Birch Board", null],
          [cedar, "cedar board", null],
          [former, "Former Board", "2020-06-30"],
        ] as const
      ).map(([id, name, dissolution_date]) => ({
        id,
        name,
        dissolution_date,
        jurisdiction_id: county,
        classification: "board" as const,
      })),
    )
    .execute();
  await addMeeting("01", "2030-02-01T18:00:00.000Z", [cedar, birch]);
  await addMeeting("02", "2030-01-20T18:00:00.000Z", [birch], "cancelled");
  await addMeeting("03", "2030-03-01T18:00:00.000Z", [birch]);
  await addMeeting("04", "2030-01-18T18:00:00.000Z", [former], "cancelled");
  await addMeeting("05", "2030-01-10T18:00:00.000Z", [birch], "cancelled");
  await addMinutes(
    await addMeeting("06", "2030-01-09T18:00:00.000Z", [birch], "held"),
  );
  await addMeeting("07", "2030-01-02T18:00:00.000Z", [birch], "held");
});

afterAll(async () => {
  await testDb.dispose();
});

beforeEach(async () => {
  await db.deleteFrom("auth_user").execute();
  await addAccount("ann");
  await addAccount("ben");
});

test("adding twice keeps one, and each account has its own", async () => {
  expect(await addFavorite(db, "ann", alder)).toBe(true);
  expect(await addFavorite(db, "ann", alder)).toBe(true);
  await addFavorite(db, "ben", birch);
  expect(await favoriteBodyIds(db, "ann")).toEqual([alder]);
  expect(await favoriteBodyIds(db, "ben")).toEqual([birch]);
  await removeFavorite(db, "ann", birch);
  expect(await favoriteBodyIds(db, "ben")).toEqual([birch]);
  await removeFavorite(db, "ann", alder);
  expect(await favoriteBodyIds(db, "ann")).toEqual([]);
});

test("deleting an account or a body removes its favorites", async () => {
  const gone = "body_01m9p0000000000000000000f5";
  await db
    .insertInto("body")
    .values({
      id: gone,
      name: "Gone",
      jurisdiction_id: county,
      classification: "board",
    })
    .execute();
  await addFavorite(db, "ann", gone);
  await addFavorite(db, "ann", alder);
  await addFavorite(db, "ben", gone);
  await db.deleteFrom("auth_user").where("id", "=", "ann").execute();
  const left = db.selectFrom("favorite_body").selectAll();
  expect(await left.execute()).toEqual([{ user_id: "ben", body_id: gone }]);
  await db.deleteFrom("body").where("id", "=", gone).execute();
  expect(await left.execute()).toEqual([]);
});

test("an account stops at the limit, but keeps what it has", async () => {
  const numbers = Array.from({ length: maxFavorites }, (_, n) => n);
  await testDb.d1.batch(
    numbers.flatMap((n) => [
      testDb.d1
        .prepare(
          "INSERT INTO body (id, name, jurisdiction_id, classification) VALUES (?, ?, ?, 'board')",
        )
        .bind(numbered(n), `Board ${n}`, county),
      testDb.d1
        .prepare("INSERT INTO favorite_body VALUES ('ann', ?)")
        .bind(numbered(n)),
    ]),
  );
  expect(await addFavorite(db, "ann", alder)).toBe(false);
  expect(await addFavorite(db, "ann", numbered(0))).toBe(true);
  expect(await addFavorite(db, "ben", alder)).toBe(true);
  expect(await listFavorites(db, "ann", now)).toHaveLength(maxFavorites);
  await removeFavorite(db, "ann", numbered(0));
  expect(await addFavorite(db, "ann", alder)).toBe(true);
});

test("a joint meeting of two favorites is listed once", async () => {
  await addFavorite(db, "ann", birch);
  await addFavorite(db, "ann", cedar);
  const meetings = await favoriteMeetings(db, "ann", 5, now);
  expect(meetings.map((m) => [m.startAt.slice(0, 10), m.body])).toEqual([
    ["2030-02-01", "cedar board"],
    ["2030-03-01", "Birch Board"],
  ]);
  expect(await favoriteMeetings(db, "ann", 1, now)).toHaveLength(1);
  expect(await favoriteMeetings(db, "ben", 5, now)).toEqual([]);
});

test("the list puts the soonest meetings first, then goes by name", async () => {
  expect(await listFavorites(db, "ann", now)).toEqual([]);
  for (const body of [former, birch, alder]) {
    // oxlint-disable-next-line no-await-in-loop -- in this order
    await addFavorite(db, "ann", body);
  }
  const list = await listFavorites(db, "ann", now);
  expect(list.map((b) => b.name)).toEqual([
    "Birch Board",
    "Alder Board",
    "Former Board",
  ]);
  const [first, second, last] = list;
  // The cancelled ones on either side of today are passed over.
  expect(first?.next?.startAt).toBe("2030-02-01T18:00:00.000Z");
  expect(first?.latest?.startAt).toBe("2030-01-09T18:00:00.000Z");
  expect(first?.latest?.records).toEqual([
    {
      type: "minutes",
      sourceUrl: "https://example.org/approved.pdf",
      mediaType: null,
      stage: "approved",
      link: null,
    },
  ]);
  expect(second).toMatchObject({ next: null, latest: null });
  // Nothing is going ahead, so its cancelled meeting shows, but sorts last.
  expect(last?.next?.status).toBe("cancelled");
  expect(last?.dissolutionDate).toBe("2020-06-30");
});
