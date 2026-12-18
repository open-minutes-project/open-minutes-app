import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";

import {
  clearBackgroundWork,
  createBackgroundWorkFixture,
  type BackgroundWorkFixture,
} from "./admin-jobs.fixture.ts";
import { seedBackgroundWork } from "./admin-jobs.seed.ts";
import {
  claimJobRun,
  createJobRun,
  failJobRun,
  getAdminOverview,
  jobDedupKeyForImport,
} from "./index.ts";

let fixture: BackgroundWorkFixture;
const limits = { dayMinutes: 150, monthMinutes: 4500 };

beforeAll(async () => {
  fixture = await createBackgroundWorkFixture();
});

beforeEach(async () => {
  await fixture.db.deleteFrom("source_backfill").execute();
  await clearBackgroundWork(fixture.db);
});

afterAll(async () => {
  await fixture.testDb.dispose();
});

/**
 * Creates a failed scheduled import for a source.
 * @param sourceId The source.
 * @param at When it was queued and failed.
 * @returns The run ID.
 */
async function failedImport(sourceId: string, at: string): Promise<string> {
  const id = await createJobRun(fixture.testDb.d1, {
    kind: "import",
    trigger: "schedule",
    targetId: sourceId,
    dedupKey: jobDedupKeyForImport(sourceId),
    queuedAt: at,
  });
  await claimJobRun(fixture.db, id, at);
  await failJobRun(fixture.db, id, { error: "Timed out", at });
  return id;
}

/**
 * Adds one active and one failed backfill.
 * @param sourceA The source with the active backfill.
 * @param sourceB The source with the failed one.
 * @returns Nothing.
 */
async function seedBackfills(sourceA: string, sourceB: string): Promise<void> {
  await fixture.db
    .insertInto("source_backfill")
    .values([
      {
        id: "source_backfill_01ma34w1w6ej29js6r14acw7aa",
        source_id: sourceA,
        range_from: "2020-01-01",
        range_to: "2020-12-31",
        cursor: "2020-07-01",
        status: "active",
        last_error: null,
      },
      {
        id: "source_backfill_01ma34w1w6ej29js6r14acw7ab",
        source_id: sourceB,
        range_from: "2020-01-01",
        range_to: "2020-12-31",
        cursor: "2020-12-31",
        status: "failed",
        last_error: "Listing failed three times",
      },
    ])
    .execute();
}

test("counts the Overview's work and lists open and failed backfills", async () => {
  const seeded = await seedBackgroundWork(fixture);
  await failedImport(seeded.sourceB, "2026-12-14T11:00:00.000Z");
  await seedBackfills(seeded.sourceA, seeded.sourceB);
  const overview = await getAdminOverview(fixture.db, {
    now: fixture.now,
    limits,
  });
  expect(overview.jobs.failedSince).toBe(1);
  expect(overview.sources).toEqual({ enabled: 2, failing: 1, openAlerts: 1 });
  expect(overview.backfills.open).toEqual([
    expect.objectContaining({
      sourceName: "Failing Source",
      status: "active",
      progress: expect.closeTo(0.5, 1),
    }),
  ]);
  expect(overview.backfills.failed).toEqual([
    expect.objectContaining({
      sourceName: "Healthy Source",
      lastError: "Listing failed three times",
    }),
  ]);
  expect(overview.links).toEqual({ due: 2, broken: 1 });
  expect(overview.transcription.budgetStop).toBeNull();
});

test("lists the last day's failed runs and open alerts as needing attention", async () => {
  const seeded = await seedBackgroundWork(fixture);
  const failed = await failedImport(seeded.sourceB, "2026-12-14T11:00:00.000Z");
  await failedImport(seeded.sourceB + "-old", "2026-12-12T11:00:00.000Z");
  const overview = await getAdminOverview(fixture.db, {
    now: fixture.now,
    limits,
  });
  expect(overview.attention.failedRuns).toEqual([
    expect.objectContaining({ id: failed, targetName: "Healthy Source" }),
  ]);
  expect(overview.attention.alerts).toEqual([
    expect.objectContaining({
      sourceId: seeded.sourceA,
      sourceName: "Failing Source",
      kind: "failing",
    }),
  ]);
  expect(overview.reviews.pending).toBeGreaterThanOrEqual(0);
});
