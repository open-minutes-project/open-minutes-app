import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";

import {
  appendJobLog,
  appendJobRunLog,
  claimJobRun,
  completeJobRun,
  createJobRun,
  getJobRun,
  heartbeatJobRun,
  isJobRunStuck,
  JOB_LOG_LIMIT,
  LINK_CHECK_DEDUP_KEY,
  jobDedupKeyForImport,
  jobQuietDeadline,
  markJobRunFailed,
  MARKED_FAILED_ERROR,
  requestJobRunCancel,
  startJobStep,
  trackJobStep,
  waitJobRun,
  type Db,
} from "./index.ts";
import { createTestDatabase, type TestDatabase } from "./testing.ts";

let testDb: TestDatabase;
let db: Db;
const admin = { id: "user-admin", role: "admin" };
const now = "2026-12-14T12:00:00.000Z";
const later = "2026-12-14T12:01:00.000Z";
const muchLater = "2026-12-14T15:00:00.000Z";

beforeAll(async () => {
  testDb = await createTestDatabase();
  ({ db } = testDb);
  await db
    .insertInto("auth_user")
    .values({
      id: admin.id,
      name: "Admin Person",
      email: "admin@example.org",
      role: admin.role,
      created_at: now,
      updated_at: now,
    })
    .execute();
});

beforeEach(async () => {
  await db.deleteFrom("job_run").execute();
});

afterAll(async () => {
  await testDb.dispose();
});

/**
 * Creates and claims an import run.
 * @param at When it was queued and claimed.
 * @returns The run ID.
 */
async function runningImport(at = now): Promise<string> {
  const id = await createJobRun(testDb.d1, {
    kind: "import",
    trigger: "schedule",
    targetId: "source_a",
    dedupKey: jobDedupKeyForImport("source_a"),
    queuedAt: at,
  });
  await claimJobRun(db, id, at);
  return id;
}

test("a run is stuck only once its deadline passes", async () => {
  const id = await runningImport();
  const run = await getJobRun(db, id, new Date(now));
  expect(run?.deadlineAt).toBe(jobQuietDeadline("import", now));
  expect(run?.stuck).toBe(false);
  expect((await getJobRun(db, id, new Date(muchLater)))?.stuck).toBe(true);
  expect(
    isJobRunStuck({ status: "running", deadlineAt: null }, new Date(muchLater)),
  ).toBe(false);
  expect(
    isJobRunStuck(
      { status: "succeeded", deadlineAt: now },
      new Date(muchLater),
    ),
  ).toBe(false);
});

test("a queued run gets the queue limit and a delay", async () => {
  const id = await createJobRun(testDb.d1, {
    kind: "link_check",
    trigger: "schedule",
    dedupKey: LINK_CHECK_DEDUP_KEY,
    queuedAt: now,
    delaySeconds: 600,
  });
  const run = await getJobRun(db, id, new Date(now));
  expect(run?.deadlineAt).toBe("2026-12-14T14:10:00.000Z");
});

test("a heartbeat moves the deadline and says whether to stop", async () => {
  const id = await runningImport();
  expect(await heartbeatJobRun(db, id, later)).toEqual({
    cancelRequested: false,
  });
  const run = await getJobRun(db, id);
  expect(run?.heartbeatAt).toBe(later);
  expect(run?.deadlineAt).toBe(jobQuietDeadline("import", later));
  await waitJobRun(db, id, later);
  expect((await getJobRun(db, id, new Date(muchLater)))?.stuck).toBe(false);
  await completeJobRun(db, id, { status: "succeeded", summary: {}, at: later });
  expect(await heartbeatJobRun(db, id, muchLater)).toBeNull();
});

test("the log keeps the newest lines", async () => {
  const id = await runningImport();
  await appendJobRunLog(db, id, [
    { at: now, level: "info", message: "Started" },
  ]);
  const many = Array.from({ length: JOB_LOG_LIMIT + 5 }, (_, i) => ({
    at: later,
    level: "info" as const,
    message: `Line ${String(i)}`,
  }));
  const stored = appendJobLog("[]", many);
  expect(JSON.parse(stored)).toHaveLength(JOB_LOG_LIMIT);
  expect(JSON.parse(stored)[0].message).toBe("Line 5");
  await completeJobRun(db, id, {
    status: "succeeded",
    summary: {},
    log: [{ at: later, level: "warn", message: "One meeting skipped" }],
    at: later,
  });
  const row = await db
    .selectFrom("job_run")
    .select("log")
    .where("id", "=", id)
    .executeTakeFirstOrThrow();
  expect(JSON.parse(row.log)).toEqual([
    { at: now, level: "info", message: "Started" },
    { at: later, level: "warn", message: "One meeting skipped" },
  ]);
});

/**
 * A clock fixed at the later test time.
 * @returns The later time.
 */
const clock = (): Date => new Date(later);

test("a step is a child run that copies its parent's trigger", async () => {
  const parent = await runningImport();
  const child = await startJobStep(
    db,
    { kind: "notices", parentId: parent, summary: { count: 2 } },
    later,
  );
  expect(child).not.toBeNull();
  const run = await getJobRun(db, String(child));
  expect(run).toMatchObject({
    kind: "notices",
    status: "running",
    parentId: parent,
    trigger: "schedule",
  });
  expect((await getJobRun(db, parent))?.heartbeatAt).toBe(later);
  expect(
    await startJobStep(db, { kind: "notices", parentId: "job_missing" }, later),
  ).toBeNull();
});

test("a tracked step records success and failure, and work runs regardless", async () => {
  const parent = await runningImport();
  const result = await trackJobStep(
    db,
    { kind: "alerts", parentId: parent },
    clock,
    (stepId) => {
      expect(stepId).toMatch(/^job_/u);
      return Promise.resolve(3);
    },
    (sent) => ({ status: "succeeded", summary: { sent }, error: null }),
  );
  expect(result).toBe(3);
  await expect(
    trackJobStep(
      db,
      { kind: "wayback", parentId: parent },
      clock,
      () => Promise.reject(new Error("Archive down")),
      () => ({ status: "succeeded", summary: {}, error: null }),
    ),
  ).rejects.toThrow("Archive down");
  const children = await db
    .selectFrom("job_run")
    .select(["kind", "status", "error"])
    .where("parent_id", "=", parent)
    .orderBy("kind")
    .execute();
  expect(children).toEqual([
    { kind: "alerts", status: "succeeded", error: null },
    { kind: "wayback", status: "failed", error: "Archive down" },
  ]);
  expect(
    await trackJobStep(
      db,
      null,
      clock,
      (stepId) => Promise.resolve(stepId),
      () => ({ status: "succeeded", summary: {}, error: null }),
    ),
  ).toBeNull();
});

test("a stop request ends a running import as cancelled", async () => {
  const id = await runningImport();
  const input = { id, actor: admin, at: later };
  expect(await requestJobRunCancel(testDb.d1, db, input)).toBe(true);
  expect(await requestJobRunCancel(testDb.d1, db, input)).toBe(false);
  expect(await heartbeatJobRun(db, id, later)).toEqual({
    cancelRequested: true,
  });
  await completeJobRun(db, id, { status: "partial", summary: {}, at: later });
  expect((await getJobRun(db, id))?.status).toBe("cancelled");
  const audits = await db
    .selectFrom("audit_event")
    .select("action")
    .where("target_id", "=", id)
    .execute();
  expect(audits).toEqual([{ action: "job_run.cancel_request" }]);
});

test("marks a stuck run failed, but not one still reporting", async () => {
  const id = await runningImport();
  expect(
    await markJobRunFailed(testDb.d1, db, { id, actor: admin, at: later }),
  ).toBe(false);
  expect(
    await markJobRunFailed(testDb.d1, db, { id, actor: admin, at: muchLater }),
  ).toBe(true);
  expect(await getJobRun(db, id)).toMatchObject({
    status: "failed",
    error: MARKED_FAILED_ERROR,
    finishedAt: muchLater,
  });
  const audits = await db
    .selectFrom("audit_event")
    .select("action")
    .where("target_id", "=", id)
    .execute();
  expect(audits).toEqual([{ action: "job_run.mark_failed" }]);
});
