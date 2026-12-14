import type { CompiledQuery } from "kysely";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";

import {
  buildCreateJobRun,
  claimJobRun,
  completeJobRun,
  createJobRun,
  failJobRun,
  getJobRun,
  jobDedupKeyForImport,
  jobDedupKeyForTranscription,
  LINK_CHECK_DEDUP_KEY,
  TRANSCRIPT_SCAN_DEDUP_KEY,
  type Db,
} from "./index.ts";
import { createTestDatabase, type TestDatabase } from "./testing.ts";

let testDb: TestDatabase;
let db: Db;
const admin = { id: "user-admin", role: "admin" };
const now = "2026-12-14T12:00:00.000Z";
const later = "2026-12-14T12:01:00.000Z";
const finished = "2026-12-14T12:02:00.000Z";

/**
 * Runs compiled statements as one D1 batch.
 * @param statements The statements.
 * @returns Nothing.
 */
async function run(statements: readonly CompiledQuery[]): Promise<void> {
  await testDb.d1.batch(
    statements.map((s) =>
      testDb.d1.prepare(s.sql).bind(...(s.parameters as unknown[])),
    ),
  );
}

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

test("a manual run and its audit event are built as one batch", async () => {
  const { id, statements } = buildCreateJobRun(db, {
    kind: "import",
    trigger: "manual",
    targetId: "source_123",
    requestedBy: admin,
    dedupKey: jobDedupKeyForImport("source_123"),
    queuedAt: now,
  });
  await run(statements);

  expect(id).toMatch(/^job_run_[0-7]/u);
  expect(await getJobRun(db, id)).toMatchObject({
    id,
    kind: "import",
    status: "queued",
    trigger: "manual",
    targetId: "source_123",
    requestedBy: {
      id: admin.id,
      name: "Admin Person",
      email: "admin@example.org",
    },
    summary: {},
    error: null,
    queuedAt: now,
    startedAt: null,
    finishedAt: null,
  });
  const audit = await db
    .selectFrom("audit_event")
    .selectAll()
    .where("target_id", "=", id)
    .executeTakeFirstOrThrow();
  expect(audit).toMatchObject({
    actor_id: admin.id,
    actor_role: admin.role,
    action: "job_run.create",
    target_id: id,
    at: now,
  });
  expect(JSON.parse(audit.after!)).toStrictEqual({
    kind: "import",
    targetId: "source_123",
  });
});

test("a scheduled run needs no requester or audit event", async () => {
  const id = await createJobRun(testDb.d1, {
    kind: "transcript_scan",
    trigger: "schedule",
    dedupKey: TRANSCRIPT_SCAN_DEDUP_KEY,
    queuedAt: now,
  });
  expect(await getJobRun(db, id)).toMatchObject({
    kind: "transcript_scan",
    status: "queued",
    trigger: "schedule",
    requestedBy: null,
  });
  const audits = await db
    .selectFrom("audit_event")
    .select("id")
    .where("target_id", "=", id)
    .execute();
  expect(audits).toStrictEqual([]);
});

test("rejects a second active run with the same deduplication key", async () => {
  await createJobRun(testDb.d1, {
    kind: "link_check",
    trigger: "schedule",
    dedupKey: LINK_CHECK_DEDUP_KEY,
    queuedAt: now,
  });
  await expect(
    createJobRun(testDb.d1, {
      kind: "link_check",
      trigger: "manual",
      requestedBy: admin,
      dedupKey: LINK_CHECK_DEDUP_KEY,
      queuedAt: later,
    }),
  ).rejects.toThrow(/unique|active|queued|running/iu);
});

test("reuses a key after an earlier run reaches a terminal status", async () => {
  const first = await createJobRun(testDb.d1, {
    kind: "link_check",
    trigger: "schedule",
    dedupKey: LINK_CHECK_DEDUP_KEY,
    queuedAt: now,
  });
  expect(await claimJobRun(db, first, later)).toBe("claimed");
  expect(
    await completeJobRun(db, first, {
      status: "succeeded",
      summary: { checked: 1 },
      at: finished,
    }),
  ).toBe(true);
  const second = await createJobRun(testDb.d1, {
    kind: "link_check",
    trigger: "manual",
    requestedBy: admin,
    dedupKey: LINK_CHECK_DEDUP_KEY,
    queuedAt: finished,
  });
  expect(second).not.toBe(first);
});

test("the transcription kind accepts a meeting target", async () => {
  const target = "meeting_01m9pc0000000000000000000a";
  const id = await createJobRun(testDb.d1, {
    kind: "transcription",
    trigger: "manual",
    requestedBy: admin,
    targetId: target,
    dedupKey: jobDedupKeyForTranscription(target),
    queuedAt: now,
  });
  expect(await getJobRun(db, id)).toMatchObject({
    kind: "transcription",
    targetId: target,
  });
});

test("claims only while active and never moves a terminal run backwards", async () => {
  const id = await createJobRun(testDb.d1, {
    kind: "transcript_scan",
    trigger: "schedule",
    dedupKey: TRANSCRIPT_SCAN_DEDUP_KEY,
    queuedAt: now,
  });
  expect(await claimJobRun(db, id, later)).toBe("claimed");
  expect(await getJobRun(db, id)).toMatchObject({
    status: "running",
    startedAt: later,
    finishedAt: null,
  });
  expect(await claimJobRun(db, id, finished)).toBe("running");
  expect((await getJobRun(db, id))?.startedAt).toBe(later);

  expect(
    await completeJobRun(db, id, {
      status: "partial",
      summary: { checked: 2, failed: 1 },
      error: "One lookup failed",
      at: finished,
    }),
  ).toBe(true);
  expect(await claimJobRun(db, id, finished)).toBe("terminal");
  expect(
    await completeJobRun(db, id, {
      status: "succeeded",
      summary: { checked: 99 },
      at: finished,
    }),
  ).toBe(false);
  expect(
    await failJobRun(db, id, { error: "late failure", at: finished }),
  ).toBe(false);
  expect(await getJobRun(db, id)).toMatchObject({
    status: "partial",
    summary: { checked: 2, failed: 1 },
    error: "One lookup failed",
    finishedAt: finished,
  });
});

test("fails a queued run whose message could not be sent", async () => {
  const id = await createJobRun(testDb.d1, {
    kind: "link_check",
    trigger: "manual",
    requestedBy: admin,
    dedupKey: LINK_CHECK_DEDUP_KEY,
    queuedAt: now,
  });
  expect(
    await failJobRun(db, id, {
      error: "Queue unavailable",
      summary: { stage: "enqueue" },
      at: later,
    }),
  ).toBe(true);
  expect(await getJobRun(db, id)).toMatchObject({
    status: "failed",
    error: "Queue unavailable",
    summary: { stage: "enqueue" },
    startedAt: null,
    finishedAt: later,
  });
});
