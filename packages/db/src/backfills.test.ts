import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";

import {
  changeBackfill,
  claimJobRun,
  completeJobRun,
  createBackfillChunkJob,
  getBackfill,
  listIdleBackfills,
  listSourceBackfills,
  OpenBackfillError,
  recordBackfillChunk,
  startBackfill,
  type ChunkOutcome,
  type Db,
} from "./index.ts";
import { createTestDatabase, type TestDatabase } from "./testing.ts";
import { newTypeId } from "./typeid.ts";

let t: TestDatabase;
let db: Db;
const admin = { id: "user-backfill-admin", role: "admin" };
const now = "2026-12-17T12:00:00.000Z";
const sourceId = "source_01m9p2hwsne5tapcn1z89ns28e";
const ok: ChunkOutcome = {
  status: "succeeded",
  meetingsDeferred: 0,
  meetingsCreated: 2,
  meetingsUpdated: 0,
  meetingsFailed: 0,
  error: null,
  durationMs: 400_000,
  budgetMs: 600_000,
};

beforeAll(async () => {
  t = await createTestDatabase();
  ({ db } = t);
  await db
    .insertInto("auth_user")
    .values({
      id: admin.id,
      name: "Backfill Admin",
      email: "backfill@example.org",
      role: "admin",
      created_at: now,
      updated_at: now,
    })
    .execute();
});

beforeEach(async () => {
  await db.updateTable("import_run").set({ backfill_id: null }).execute();
  await db.deleteFrom("job_run").execute();
  await db.deleteFrom("source_backfill").execute();
});

afterAll(async () => {
  await t.dispose();
});

/**
 * Starts a backfill of NCSD's 2024 meetings.
 * @returns Its ID.
 */
async function start2024(): Promise<string> {
  return await startBackfill(t.d1, db, {
    sourceId,
    range: { from: "2024-01-01", to: "2024-12-31" },
    actor: admin,
    now,
  });
}

it("seeds NCSD's history back to 2015", async () => {
  const fresh = await createTestDatabase();
  const rows = await fresh.db
    .selectFrom("source_backfill")
    .select(["source_id", "range_from", "range_to", "cursor", "status"])
    .where("source_id", "=", sourceId)
    .execute();
  const source = await fresh.db
    .selectFrom("source")
    .select("earliest_date")
    .where("id", "=", sourceId)
    .executeTakeFirstOrThrow();
  await fresh.dispose();
  expect(rows).toStrictEqual([
    {
      source_id: sourceId,
      range_from: "2015-01-01",
      range_to: "2024-12-31",
      cursor: "2024-12-31",
      status: "active",
    },
  ]);
  expect(source.earliest_date).toBe("2015-01-01");
});

it("starts a backfill, audits it and allows one open per source", async () => {
  const id = await start2024();
  expect(await getBackfill(db, id)).toMatchObject({
    cursor: "2024-12-31",
    chunk_days: 90,
    status: "active",
    requested_by: admin.id,
  });
  const audit = await db
    .selectFrom("audit_event")
    .select("action")
    .where("target_id", "=", sourceId)
    .where("action", "=", "source.backfill.start")
    .execute();
  expect(audit.length).toBeGreaterThan(0);
  await expect(start2024()).rejects.toBeInstanceOf(OpenBackfillError);
});

it("queues one chunk at a time, newest first", async () => {
  const id = await start2024();
  expect(await listIdleBackfills(db)).toStrictEqual([id]);
  const message = await createBackfillChunkJob(t.d1, db, id, now);
  expect(message).toMatchObject({
    sourceId,
    trigger: "schedule",
    backfillId: id,
    range: { from: "2024-10-03", to: "2024-12-31" },
  });
  expect(await createBackfillChunkJob(t.d1, db, id, now)).toBeNull();
  expect(await listIdleBackfills(db)).toStrictEqual([]);
});

it("saves its place after a chunk, once", async () => {
  const id = await start2024();
  const message = (await createBackfillChunkJob(t.d1, db, id, now))!;
  await claimJobRun(db, message.jobRunId, now);
  await completeJobRun(db, message.jobRunId, {
    status: "succeeded",
    summary: {},
    at: now,
  });
  const run = { runId: newTypeId("import_run"), outcome: ok };
  await db
    .insertInto("import_run")
    .values({
      id: run.runId,
      source_id: sourceId,
      trigger: "schedule",
      replay_of_id: null,
      plugin_id: "boardbook",
      plugin_version: "3.0.0",
      range_from: message.range.from,
      range_to: message.range.to,
      started_at: now,
      finished_at: null,
    })
    .execute();
  expect(await recordBackfillChunk(db, id, message.range, run, now)).toBe(
    "active",
  );
  // A retry of the same chunk changes nothing.
  expect(await recordBackfillChunk(db, id, message.range, run, now)).toBe(null);
  expect(await getBackfill(db, id)).toMatchObject({
    cursor: "2024-10-02",
    chunks_done: 1,
    meetings_created: 2,
  });
  const [summary] = await listSourceBackfills(db, sourceId);
  expect(summary).toMatchObject({
    id,
    chunkActive: false,
    requestedBy: "Backfill Admin",
  });
  expect(summary!.progress).toBeCloseTo(90 / 366, 5);
});

it("pauses, resumes and cancels with audit events", async () => {
  const id = await start2024();
  const act = async (action: "pause" | "resume" | "cancel") =>
    await changeBackfill(t.d1, db, { id, action, actor: admin, now });
  expect(await act("resume")).toBeNull();
  expect(await act("pause")).toBe("paused");
  expect(await listIdleBackfills(db)).toStrictEqual([]);
  expect(await createBackfillChunkJob(t.d1, db, id, now)).toBeNull();
  expect(await act("resume")).toBe("active");
  expect(await act("cancel")).toBe("cancelled");
  expect((await getBackfill(db, id))?.finished_at).toBe(now);
  // Cancelled frees the source for a new backfill.
  await expect(start2024()).resolves.toMatch(/^source_backfill_/u);
});

it("becomes done when nothing is left", async () => {
  const id = await start2024();
  await db
    .updateTable("source_backfill")
    .set({ cursor: "2023-12-31" })
    .where("id", "=", id)
    .execute();
  expect(await createBackfillChunkJob(t.d1, db, id, now)).toBeNull();
  expect((await getBackfill(db, id))?.status).toBe("done");
});

/**
 * Reads the runs that stand for backfills, oldest first.
 * @returns Each run's status and deadline.
 */
async function backfillRuns(): Promise<
  { id: string; status: string; deadline_at: string | null }[]
> {
  return await db
    .selectFrom("job_run")
    .select(["id", "status", "deadline_at"])
    .where("kind", "=", "backfill")
    .orderBy("queued_at")
    .orderBy("id")
    .execute();
}

it("tracks a backfill as one run with its chunks under it", async () => {
  const id = await start2024();
  const message = (await createBackfillChunkJob(t.d1, db, id, now, 300))!;
  const [parent] = await backfillRuns();
  expect(parent).toMatchObject({ status: "running" });
  const chunk = await db
    .selectFrom("job_run")
    .select(["parent_id", "deadline_at"])
    .where("id", "=", message.jobRunId)
    .executeTakeFirstOrThrow();
  expect(chunk).toStrictEqual({
    parent_id: parent!.id,
    deadline_at: "2026-12-17T14:05:00.000Z",
  });
  const act = async (action: "pause" | "resume" | "cancel") =>
    await changeBackfill(t.d1, db, { id, action, actor: admin, now });
  await act("pause");
  expect(await backfillRuns()).toMatchObject([
    { status: "paused", deadline_at: null },
  ]);
  await act("resume");
  expect(await backfillRuns()).toMatchObject([{ status: "running" }]);
  await act("cancel");
  expect(await backfillRuns()).toMatchObject([{ status: "cancelled" }]);
});

it("ends the backfill's run as succeeded when it's done", async () => {
  const id = await start2024();
  await createBackfillChunkJob(t.d1, db, id, now);
  await db
    .updateTable("source_backfill")
    .set({ cursor: "2023-12-31" })
    .where("id", "=", id)
    .execute();
  await db.deleteFrom("job_run").where("kind", "=", "import").execute();
  expect(await createBackfillChunkJob(t.d1, db, id, now)).toBeNull();
  expect(await backfillRuns()).toMatchObject([{ status: "succeeded" }]);
});
