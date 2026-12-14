import { createDb, LINK_CHECK_DEDUP_KEY, newTypeId } from "@pma/db";
import { createTestDatabase, type TestDatabase } from "@pma/db/testing";
import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";

import {
  runScheduledJobs,
  runScheduledLinkCheck,
  type ImportMessage,
} from "./job-scheduler.ts";

const now = new Date("2026-12-14T12:00:00.000Z");

let testDb: TestDatabase;
const sourceA = newTypeId("source");
const sourceB = newTypeId("source");
const sourceOff = newTypeId("source");

/**
 * A queue stand-in that records batches.
 * @param fail Whether sending should throw.
 * @returns The queue and recorded batches.
 */
function fakeQueue(fail = false): {
  queue: Queue<ImportMessage>;
  batches: { body: ImportMessage }[][];
} {
  const batches: { body: ImportMessage }[][] = [];
  const queue = {
    sendBatch: (batch: { body: ImportMessage }[]) => {
      if (fail) return Promise.reject(new Error("queue unavailable"));
      batches.push(batch);
      return Promise.resolve();
    },
  } as unknown as Queue<ImportMessage>;
  return { queue, batches };
}

beforeAll(async () => {
  testDb = await createTestDatabase();
});

beforeEach(async () => {
  const db = createDb(testDb.d1);
  await db.deleteFrom("job_run").execute();
  await db.updateTable("source").set({ enabled: 0 }).execute();
  await db
    .deleteFrom("source")
    .where("id", "in", [sourceA, sourceB, sourceOff])
    .execute();
  await db
    .insertInto("source")
    .values([
      { id: sourceA, plugin_id: "example", name: "A", enabled: 1 },
      { id: sourceB, plugin_id: "example", name: "B", enabled: 1 },
      { id: sourceOff, plugin_id: "example", name: "Off", enabled: 0 },
    ])
    .execute();
});

afterAll(async () => {
  await testDb.dispose();
});

/**
 * Verifies the scheduled messages and their matching job rows.
 * @param db The database.
 * @param result The created run IDs.
 * @param batches The sent queue batches.
 * @returns Nothing.
 */
async function expectScheduledRuns(
  db: ReturnType<typeof createDb>,
  result: { jobRunIds: string[] },
  batches: { body: ImportMessage }[][],
): Promise<void> {
  expect(result.jobRunIds).toHaveLength(3);
  expect(batches).toHaveLength(1);
  expect(batches[0]).toHaveLength(3);
  const messages = batches[0]!.map((message) => message.body);
  expect(messages).toEqual(
    expect.arrayContaining([
      { sourceId: sourceA, trigger: "schedule", jobRunId: expect.any(String) },
      { sourceId: sourceB, trigger: "schedule", jobRunId: expect.any(String) },
      { kind: "captions", jobRunId: expect.any(String) },
    ]),
  );
  const jobs = await db.selectFrom("job_run").selectAll().execute();
  expect(jobs).toHaveLength(3);
  expect(jobs.filter((job) => job.kind === "import")).toMatchObject([
    expect.objectContaining({
      target_id: expect.any(String),
      status: "queued",
      trigger: "schedule",
    }),
    expect.objectContaining({
      target_id: expect.any(String),
      status: "queued",
      trigger: "schedule",
    }),
  ]);
  expect(jobs.find((job) => job.kind === "transcript_scan")).toMatchObject({
    status: "queued",
    trigger: "schedule",
    requested_by: null,
  });
  const ids = (messages as { jobRunId: string }[]).map(
    (message) => message.jobRunId,
  );
  expect(ids).toEqual(result.jobRunIds);
  const audits = await db
    .selectFrom("audit_event")
    .select("id")
    .where("target_id", "in", result.jobRunIds)
    .execute();
  expect(audits).toStrictEqual([]);
}

it("creates a job for each enabled source and the transcript scan, then deduplicates an active cron", async () => {
  const { queue, batches } = fakeQueue();
  const first = await runScheduledJobs(
    { DB: testDb.d1, IMPORT_QUEUE: queue },
    now,
  );
  await expectScheduledRuns(createDb(testDb.d1), first, batches);

  const second = await runScheduledJobs(
    { DB: testDb.d1, IMPORT_QUEUE: queue },
    new Date(now.getTime() + 60_000),
  );
  expect(second.jobRunIds).toStrictEqual([]);
  expect(batches).toHaveLength(1);
});

it("marks every created run failed when the queue send fails", async () => {
  const { queue, batches } = fakeQueue(true);
  await expect(
    runScheduledJobs({ DB: testDb.d1, IMPORT_QUEUE: queue }, now),
  ).rejects.toThrow("queue unavailable");
  expect(batches).toStrictEqual([]);
  const db = createDb(testDb.d1);
  const jobs = await db.selectFrom("job_run").selectAll().execute();
  expect(jobs).toHaveLength(3);
  for (const job of jobs) {
    expect(job).toMatchObject({
      status: "failed",
      started_at: null,
      finished_at: expect.any(String),
    });
    expect(job.error).toContain("queue unavailable");
  }
});

it("records the direct hourly cron as a running then succeeded job", async () => {
  const summary = await runScheduledLinkCheck({ DB: testDb.d1 }, now, () =>
    Promise.resolve({
      links: {
        checked: 0,
        broken: 0,
        archived: 0,
        saveRequests: 0,
        errors: [],
      },
    }),
  );
  expect(summary?.links).toMatchObject({
    checked: 0,
    broken: 0,
    archived: 0,
    saveRequests: 0,
    errors: [],
  });
  const db = createDb(testDb.d1);
  const jobs = await db.selectFrom("job_run").selectAll().execute();
  expect(jobs).toHaveLength(1);
  expect(jobs[0]).toMatchObject({
    kind: "link_check",
    trigger: "schedule",
    status: "succeeded",
    requested_by: null,
    started_at: now.toISOString(),
    dedup_key: LINK_CHECK_DEDUP_KEY,
  });
  expect(jobs[0]?.finished_at).toBeTruthy();
  expect(JSON.parse(jobs[0]!.summary)).toMatchObject({
    checked: 0,
    broken: 0,
    archived: 0,
    saveRequests: 0,
    errorCount: 0,
  });
});

it("skips the direct cron while an equivalent link check is active", async () => {
  const db = createDb(testDb.d1);
  await db.deleteFrom("job_run").execute();
  await db
    .insertInto("job_run")
    .values({
      id: newTypeId("job_run"),
      kind: "link_check",
      status: "queued",
      trigger: "schedule",
      requested_by: null,
      dedup_key: LINK_CHECK_DEDUP_KEY,
      queued_at: now.toISOString(),
    })
    .execute();
  expect(await runScheduledLinkCheck({ DB: testDb.d1 }, now)).toBeNull();
  expect(await db.selectFrom("job_run").selectAll().execute()).toHaveLength(1);
});
