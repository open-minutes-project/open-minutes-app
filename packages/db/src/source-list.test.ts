import { sql } from "kysely";
import { afterAll, beforeAll, expect, test } from "vitest";

import { getSourceCoverage, listSourcePage, type Db } from "./index.ts";
import { createTestDatabase, type TestDatabase } from "./testing.ts";

let testDb: TestDatabase;
let db: Db;
const SOURCES = 1200;

/**
 * A seeded source's ID.
 * @param i Its number.
 * @returns The ID.
 */
function sourceId(i: number): string {
  return `source_${String(i).padStart(26, "0")}`;
}

/**
 * Maps source 7 to a body and gives it two meetings, years apart.
 * @returns Nothing.
 */
async function seedSourceSeven(): Promise<void> {
  const body = await db
    .selectFrom("body")
    .select(["id", "jurisdiction_id"])
    .orderBy("id")
    .executeTakeFirstOrThrow();
  await db
    .insertInto("source_body")
    .values({
      source_id: sourceId(7),
      scheme: "test",
      value: "7",
      body_id: body.id,
    })
    .execute();
  await db
    .insertInto("meeting")
    .values([
      {
        id: "meeting_00000000000000000000000001",
        title: "Early",
        status: "held",
        start_at: "2019-03-01T18:00:00Z",
        time_zone: "America/Los_Angeles",
        source_id: sourceId(7),
      },
      {
        id: "meeting_00000000000000000000000002",
        title: "Late",
        status: "held",
        start_at: "2026-11-01T18:00:00Z",
        time_zone: "America/Los_Angeles",
        source_id: sourceId(7),
      },
    ])
    .execute();
}

/**
 * Gives source 900 a failed last run.
 * @returns Nothing.
 */
async function seedFailingRun(): Promise<void> {
  await db
    .insertInto("import_run")
    .values({
      id: "import_run_00000000000000000000000001",
      source_id: sourceId(900),
      trigger: "schedule",
      plugin_id: "example",
      plugin_version: "1",
      status: "failed",
      started_at: "2026-12-18T12:00:00.000Z",
    })
    .execute();
  await db
    .updateTable("source")
    .set({ last_run_id: "import_run_00000000000000000000000001" })
    .where("id", "=", sourceId(900))
    .execute();
}

beforeAll(async () => {
  testDb = await createTestDatabase();
  ({ db } = testDb);
  await db.deleteFrom("source").execute();
  // Many sources at once: the list must stay quick at this size.
  await sql`
    WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < ${SOURCES})
    INSERT INTO source (id, plugin_id, name, enabled)
    SELECT 'source_' || printf('%026d', i),
      CASE WHEN i % 4 = 0 THEN 'boardbook' ELSE 'example' END,
      'Source ' || printf('%04d', i),
      CASE WHEN i % 50 = 0 THEN 0 ELSE 1 END
    FROM n
  `.execute(db);
  await seedSourceSeven();
  await seedFailingRun();
}, 60_000);

afterAll(async () => {
  await testDb.dispose();
});

test("pages through many sources, failing ones first", async () => {
  const started = performance.now();
  const first = await listSourcePage(db, { pageSize: 50 });
  expect(performance.now() - started).toBeLessThan(5000);
  expect(first.total).toBe(SOURCES);
  expect(first.rows).toHaveLength(50);
  expect(first.rows[0]).toMatchObject({ id: sourceId(900), failing: true });
  expect(first.rows[1]?.name).toBe("Source 0001");
  expect(first.counts).toEqual({ failing: 1, alert: 0, off: SOURCES / 50 });
  const last = await listSourcePage(db, { pageSize: 50, page: 24 });
  expect(last.rows.at(-1)?.name).toBe("Source 1200");
  expect((await listSourcePage(db, { page: 99 })).rows).toEqual([]);
});

test("searches by name and filters by plugin, place and health", async () => {
  const search = await listSourcePage(db, { q: "source 012" });
  expect(search.total).toBe(10);
  expect((await listSourcePage(db, { pluginId: "boardbook" })).total).toBe(
    SOURCES / 4,
  );
  expect((await listSourcePage(db, { health: "off" })).total).toBe(
    SOURCES / 50,
  );
  expect((await listSourcePage(db, { health: "failing" })).total).toBe(1);
  expect((await listSourcePage(db, { health: "never" })).total).toBe(
    SOURCES - 1,
  );
  const page = await listSourcePage(db, { q: "source 0007" });
  const place = page.rows[0]?.places[0];
  expect(place).toBeDefined();
  const byPlace = await listSourcePage(db, { placeId: String(place?.id) });
  expect(byPlace.rows.map((r) => r.id)).toEqual([sourceId(7)]);
  expect(byPlace.places).toContainEqual(place);
});

test("shows each source's coverage", async () => {
  const [row] = (await listSourcePage(db, { q: "source 0007" })).rows;
  expect(row?.coverage).toEqual({
    earliest: "2019-03-01T18:00:00Z",
    latest: "2026-11-01T18:00:00Z",
    meetings: 2,
  });
  const [other] = (await listSourcePage(db, { q: "source 0008" })).rows;
  expect(other?.coverage).toBeNull();
});

test("counts a source's meetings by year", async () => {
  expect(await getSourceCoverage(db, sourceId(7))).toEqual([
    { year: 2026, meetings: 1 },
    { year: 2019, meetings: 1 },
  ]);
  expect(await getSourceCoverage(db, sourceId(8))).toEqual([]);
});
