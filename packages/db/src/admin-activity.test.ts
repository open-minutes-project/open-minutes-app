import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";

import {
  clearBackgroundWork,
  createBackgroundWorkFixture,
  type BackgroundWorkFixture,
} from "./admin-jobs.fixture.ts";
import { seedBackgroundWork } from "./admin-jobs.seed.ts";
import {
  cancelJobRun,
  claimJobRun,
  createJobRun,
  failJobRun,
  getActivityDetail,
  getJobRun,
  getJobRunHealth,
  jobDedupKeyForBackfill,
  jobDedupKeyForImport,
  jobRunActions,
  listActivity,
  listJobRunPage,
} from "./index.ts";

let fixture: BackgroundWorkFixture;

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

test("lists every kind of run newest first, with filters and pages", async () => {
  const seeded = await seedBackgroundWork(fixture);
  const all = await listActivity(fixture.db, { pageSize: 2 });
  expect(all.total).toBeGreaterThanOrEqual(6);
  expect(all.rows).toHaveLength(2);
  expect(all.page).toBe(1);

  const second = await listActivity(fixture.db, { pageSize: 2, page: 2 });
  expect(second.rows.map((r) => r.id)).not.toEqual(all.rows.map((r) => r.id));

  const imports = await listActivity(fixture.db, { kinds: ["import"] });
  expect(imports.rows.map((r) => r.id).toSorted()).toEqual(
    [seeded.currentImport, seeded.recentImport].toSorted(),
  );
  expect(imports.rows.find((r) => r.id === seeded.currentImport)).toMatchObject(
    { targetName: "Failing Source", status: "queued" },
  );

  const queued = await listJobRunPage(fixture.db, { statuses: ["queued"] });
  expect(queued.rows.every((r) => r.status === "queued")).toBe(true);

  const manual = await listJobRunPage(fixture.db, { trigger: "manual" });
  expect(manual.rows.every((r) => r.trigger === "manual")).toBe(true);

  const forSource = await listJobRunPage(fixture.db, {
    targetId: seeded.sourceA,
  });
  expect(forSource.rows.map((r) => r.id)).toEqual([seeded.currentImport]);

  const none = await listJobRunPage(fixture.db, {
    queuedFrom: "2027-01-01T00:00:00.000Z",
  });
  expect(none).toMatchObject({ total: 0, rows: [] });
  const before = await listJobRunPage(fixture.db, {
    queuedBefore: "2000-01-01T00:00:00.000Z",
  });
  expect(before.total).toBe(0);
});

test("clamps the page size and page number", async () => {
  await seedBackgroundWork(fixture);
  const page = await listJobRunPage(fixture.db, { pageSize: 500, page: -3 });
  expect(page).toMatchObject({ page: 1, pageSize: 100 });
});

test("counts queued, running and recently failed runs", async () => {
  const seeded = await seedBackgroundWork(fixture);
  await failedImport(seeded.sourceB, "2026-12-14T11:00:00.000Z");
  await failedImport(seeded.sourceA + "-old", "2026-12-10T11:00:00.000Z");
  const health = await getJobRunHealth(fixture.db, "2026-12-13T12:00:00.000Z");
  expect(health.queued).toBeGreaterThanOrEqual(1);
  expect(health.oldestQueuedAt).toBe(fixture.now.toISOString());
  expect(health.failedSince).toBe(1);
});

test("offers Retry for failed runs and Cancel for queued ones", () => {
  const base = { targetId: "source_x", summary: {} };
  expect(
    jobRunActions({ ...base, kind: "import", status: "failed" }),
  ).toMatchObject({ retry: null, cancel: expect.any(String) });
  expect(
    jobRunActions({ ...base, kind: "import", status: "partial" }).retry,
  ).toBeNull();
  expect(
    jobRunActions({ ...base, kind: "link_check", status: "queued" }),
  ).toMatchObject({ retry: expect.any(String), cancel: null });
  expect(
    jobRunActions({ ...base, kind: "import", status: "running" }).cancel,
  ).toMatch(/already started/u);
  expect(
    jobRunActions({
      kind: "import",
      status: "failed",
      targetId: null,
      summary: {},
    }).retry,
  ).toMatch(/no target/u);
  const chunk = jobRunActions({
    ...base,
    kind: "import",
    status: "failed",
    summary: { backfillId: "source_backfill_x" },
  });
  expect(chunk.retry).toMatch(/backfill/u);
  expect(chunk.cancel).toMatch(/backfill/u);
});

test("cancels a queued run once, frees its key and records who did it", async () => {
  const { d1 } = fixture.testDb;
  const id = await createJobRun(d1, {
    kind: "link_check",
    trigger: "schedule",
    dedupKey: "link_check",
    queuedAt: fixture.now.toISOString(),
  });
  const at = "2026-12-14T12:05:00.000Z";
  expect(
    await cancelJobRun(d1, fixture.db, { id, actor: fixture.admin, at }),
  ).toBe(true);
  expect(await getJobRun(fixture.db, id)).toMatchObject({
    status: "cancelled",
    finishedAt: at,
  });
  // The consumer skips it, and the next run can use the key.
  expect(await claimJobRun(fixture.db, id, at)).toBe("terminal");
  await createJobRun(d1, {
    kind: "link_check",
    trigger: "schedule",
    dedupKey: "link_check",
    queuedAt: at,
  });

  expect(
    await cancelJobRun(d1, fixture.db, { id, actor: fixture.admin, at }),
  ).toBe(false);
  const detail = await getActivityDetail(fixture.db, id);
  expect(detail?.history).toEqual([
    {
      action: "job_run.cancel",
      at,
      actorName: "Console Admin",
      actorEmail: "console@example.org",
      relatedRunId: null,
    },
  ]);
});

test("leaves a running run alone and audits nothing", async () => {
  const { d1 } = fixture.testDb;
  const id = await createJobRun(d1, {
    kind: "link_check",
    trigger: "schedule",
    dedupKey: "link_check",
    queuedAt: fixture.now.toISOString(),
  });
  await claimJobRun(fixture.db, id, fixture.now.toISOString());
  expect(
    await cancelJobRun(d1, fixture.db, {
      id,
      actor: fixture.admin,
      at: fixture.now.toISOString(),
    }),
  ).toBe(false);
  expect((await getJobRun(fixture.db, id))?.status).toBe("running");
  expect(
    await fixture.db
      .selectFrom("audit_event")
      .selectAll()
      .where("target_id", "=", id)
      .where("action", "=", "job_run.cancel")
      .execute(),
  ).toEqual([]);
});

test("links a retry and the run it retried in both histories", async () => {
  const seeded = await seedBackgroundWork(fixture);
  const failed = await failedImport(seeded.sourceB, "2026-12-14T11:00:00.000Z");
  const retry = await createJobRun(fixture.testDb.d1, {
    kind: "import",
    trigger: "manual",
    targetId: seeded.sourceB,
    requestedBy: fixture.admin,
    dedupKey: jobDedupKeyForImport(seeded.sourceB),
    queuedAt: fixture.now.toISOString(),
    retryOf: failed,
  });
  const original = await getActivityDetail(fixture.db, failed);
  expect(original?.history).toEqual([
    expect.objectContaining({ action: "job_run.retry", relatedRunId: retry }),
  ]);
  const created = await getActivityDetail(fixture.db, retry);
  expect(created?.history).toEqual([
    expect.objectContaining({
      action: "job_run.create",
      actorName: "Console Admin",
      relatedRunId: failed,
    }),
  ]);
  expect(created?.run.targetName).toBe("Healthy Source");
  expect(created?.actions.cancel).toBeNull();
});

test("shows a run's import counts, log and errors", async () => {
  const seeded = await seedBackgroundWork(fixture);
  const importRunId = (
    await fixture.db
      .selectFrom("source")
      .select("last_run_id")
      .where("id", "=", seeded.sourceA)
      .executeTakeFirstOrThrow()
  ).last_run_id!;
  await fixture.db
    .updateTable("import_run")
    .set({
      range_from: "2026-11-01",
      range_to: "2026-12-31",
      meetings_listed: 3,
      log: JSON.stringify(["listing", "done", 7]),
      errors: JSON.stringify([{ ref: "m1", message: "Bad date" }, "junk"]),
    })
    .where("id", "=", importRunId)
    .execute();
  const id = await createJobRun(fixture.testDb.d1, {
    kind: "import",
    trigger: "schedule",
    targetId: seeded.sourceA + "-x",
    dedupKey: "e2e:detail",
    importRunId,
    queuedAt: fixture.now.toISOString(),
  });
  const detail = await getActivityDetail(fixture.db, id);
  expect(detail?.importRun).toMatchObject({
    id: importRunId,
    rangeFrom: "2026-11-01",
    rangeTo: "2026-12-31",
    meetingsListed: 3,
    log: ["listing", "done"],
    errors: [{ ref: "m1", message: "Bad date" }],
  });
  expect(
    await getActivityDetail(fixture.db, "job_run_missing"),
  ).toBeUndefined();
});

test("points a backfill chunk to its backfill instead of offering actions", async () => {
  const seeded = await seedBackgroundWork(fixture);
  const id = await createJobRun(fixture.testDb.d1, {
    kind: "import",
    trigger: "schedule",
    targetId: seeded.sourceB,
    dedupKey: jobDedupKeyForBackfill("source_backfill_x"),
    summary: { backfillId: "source_backfill_x" },
    queuedAt: fixture.now.toISOString(),
  });
  const detail = await getActivityDetail(fixture.db, id);
  expect(detail?.backfill).toEqual({
    id: "source_backfill_x",
    sourceId: seeded.sourceB,
  });
  expect(detail?.actions.cancel).toMatch(/backfill/u);
});
