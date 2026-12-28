import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";

import {
  getBackfill,
  listSourceBackfills,
  recheckRange,
  startDueRechecks,
  type Db,
} from "./index.ts";
import { createTestDatabase, type TestDatabase } from "./testing.ts";
import { newTypeId } from "./typeid.ts";

let t: TestDatabase;
let db: Db;
const now = new Date("2026-12-28T12:00:00.000Z");
const sources = [newTypeId("source"), newTypeId("source"), newTypeId("source")];

/**
 * A moment some days after `now`.
 * @param days How many days.
 * @returns The moment.
 */
const later = (days: number): Date =>
  new Date(now.getTime() + days * 86_400_000);

/**
 * Closes backfills, as if they had run.
 * @param ids The backfills.
 * @param status How they ended.
 */
async function finish(ids: string[], status: "done" | "failed" = "done") {
  await db
    .updateTable("source_backfill")
    .set({ status })
    .where("id", "in", ids)
    .execute();
}

beforeAll(async () => {
  t = await createTestDatabase();
  ({ db } = t);
  await db.updateTable("source").set({ enabled: 0 }).execute();
});

beforeEach(async () => {
  await db.deleteFrom("source_backfill").execute();
  await db.deleteFrom("source").where("id", "in", sources).execute();
  await db
    .insertInto("source")
    .values(
      sources.map((id, i) => ({
        id,
        plugin_id: "example",
        name: `Source ${i}`,
        earliest_date: "2025-01-01",
        last_success_at: now.toISOString(),
      })),
    )
    .execute();
});

afterAll(async () => {
  await t.dispose();
});

it("covers six months up to the routine window, within the source's dates", () => {
  const source = {
    lookback_days: 30,
    earliest_date: "2025-01-01",
    latest_date: null,
    created_at: "2026-12-01T00:00:00.000Z",
  };
  expect(recheckRange(source, now)).toStrictEqual({
    from: "2026-07-01",
    to: "2026-11-27",
  });
  expect(
    recheckRange(
      { ...source, earliest_date: "2026-10-01", latest_date: "2026-10-31" },
      now,
    ),
  ).toStrictEqual({ from: "2026-10-01", to: "2026-10-31" });
  // A source that ended long ago has nothing left to recheck.
  expect(
    recheckRange({ ...source, latest_date: "2025-07-31" }, now),
  ).toBeNull();
  // Without an earliest date, only what routine runs have already covered.
  expect(recheckRange({ ...source, earliest_date: null }, now)).toStrictEqual({
    from: "2026-11-01",
    to: "2026-11-27",
  });
});

it("starts two at a time, then each source again a week later", async () => {
  const first = await startDueRechecks(db, now);
  expect(first).toHaveLength(2);
  const second = await startDueRechecks(db, now);
  expect(second).toHaveLength(1);
  await finish([...first, ...second]);
  expect(await startDueRechecks(db, later(6))).toStrictEqual([]);
  expect(await startDueRechecks(db, later(7))).toHaveLength(2);
  const source = await db
    .selectFrom("source")
    .select("earliest_date")
    .where("id", "=", sources[0]!)
    .executeTakeFirstOrThrow();
  expect(source.earliest_date).toBe("2025-01-01");
});

it("skips sources that are off, never worked or have a backfill open", async () => {
  await db
    .updateTable("source")
    .set({ enabled: 0 })
    .where("id", "=", sources[0]!)
    .execute();
  await db
    .updateTable("source")
    .set({ last_success_at: null })
    .where("id", "=", sources[1]!)
    .execute();
  await db
    .insertInto("source_backfill")
    .values({
      id: newTypeId("source_backfill"),
      source_id: sources[2]!,
      range_from: "2025-01-01",
      range_to: "2025-12-31",
      cursor: "2025-12-31",
      status: "paused",
    })
    .execute();
  expect(await startDueRechecks(db, now)).toStrictEqual([]);
});

it("closes last week's failed recheck and lists only the latest", async () => {
  const old = await startDueRechecks(db, now);
  const { source_id } = (await getBackfill(db, old[0]!))!;
  await finish(old, "failed");
  await db
    .deleteFrom("source")
    .where("id", "not in", [source_id])
    .where("id", "in", sources)
    .execute();
  const [next] = await startDueRechecks(db, later(7));
  expect((await getBackfill(db, old[0]!))?.status).toBe("cancelled");
  expect(await listSourceBackfills(db, source_id)).toMatchObject([
    { id: next, recheck: true, requestedBy: null, status: "active" },
  ]);
});
