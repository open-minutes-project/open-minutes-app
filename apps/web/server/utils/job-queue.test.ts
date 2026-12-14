import { createDb, getJobRun, type Actor, type Db } from "@pma/db";
import { createTestDatabase, type TestDatabase } from "@pma/db/testing";
import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";

import type { IngestMessage } from "../env";
import {
  enqueueManualJobs,
  JobEnqueueError,
  type JobQueue,
} from "./job-queue.ts";

const admin: Actor = { id: "user-admin", role: "admin" };
const now = new Date("2026-12-14T12:00:00.000Z");

let testDb: TestDatabase;
let db: Db;

/**
 * A queue stand-in that records sent messages.
 * @param fail Whether sending throws.
 * @returns The queue and sent message bodies.
 */
function fakeQueue(fail = false): {
  queue: JobQueue;
  sent: IngestMessage[];
} {
  const sent: IngestMessage[] = [];
  return {
    queue: {
      sendBatch: (messages) => {
        if (fail) return Promise.reject(new Error("queue unavailable"));
        sent.push(...messages.map((message) => message.body));
        return Promise.resolve();
      },
    },
    sent,
  };
}

beforeAll(async () => {
  testDb = await createTestDatabase();
  db = createDb(testDb.d1);
  await db
    .insertInto("auth_user")
    .values({
      id: admin.id,
      name: "Admin Person",
      email: "admin@example.org",
      role: admin.role,
      created_at: now.toISOString(),
      updated_at: now.toISOString(),
    })
    .execute();
});

beforeEach(async () => {
  await db.deleteFrom("job_run").execute();
});

afterAll(async () => {
  await testDb.dispose();
});

it("persists each manual run with its audit event before queueing its message", async () => {
  const { queue, sent } = fakeQueue();
  const result = await enqueueManualJobs({
    d1: testDb.d1,
    db,
    queue,
    admin,
    now,
    jobs: [
      {
        kind: "transcript_scan",
        dedupKey: "transcript_scan",
        message: (jobRunId) => ({ kind: "captions", jobRunId }),
      },
    ],
  });
  expect(result).toStrictEqual({
    runIds: [expect.stringMatching(/^job_run_/u)],
    duplicateKeys: [],
  });
  const id = result.runIds[0]!;
  expect(await getJobRun(db, id)).toMatchObject({
    id,
    kind: "transcript_scan",
    status: "queued",
    trigger: "manual",
    requestedBy: {
      id: admin.id,
      name: "Admin Person",
      email: "admin@example.org",
    },
  });
  expect(sent).toStrictEqual([{ kind: "captions", jobRunId: id }]);
  const audit = await db
    .selectFrom("audit_event")
    .selectAll()
    .where("target_id", "=", id)
    .executeTakeFirstOrThrow();
  expect(audit).toMatchObject({
    actor_id: admin.id,
    action: "job_run.create",
    after: JSON.stringify({ kind: "transcript_scan", targetId: null }),
  });
});

it("skips an equivalent active run and does not send a duplicate message", async () => {
  const { queue, sent } = fakeQueue();
  const jobs = [
    {
      kind: "link_check" as const,
      dedupKey: "link_check",
      message: (jobRunId: string) => ({ kind: "hourly" as const, jobRunId }),
    },
  ];
  await enqueueManualJobs({ d1: testDb.d1, db, queue, admin, now, jobs });
  const duplicate = await enqueueManualJobs({
    d1: testDb.d1,
    db,
    queue,
    admin,
    now: new Date(now.getTime() + 1000),
    jobs,
  });
  expect(duplicate).toStrictEqual({
    runIds: [],
    duplicateKeys: ["link_check"],
  });
  expect(sent).toHaveLength(1);
  expect(await db.selectFrom("job_run").selectAll().execute()).toHaveLength(1);
});

it("marks a run failed when its message cannot be sent", async () => {
  const { queue } = fakeQueue(true);
  let thrown: unknown;
  try {
    await enqueueManualJobs({
      d1: testDb.d1,
      db,
      queue,
      admin,
      now,
      jobs: [
        {
          kind: "link_check",
          dedupKey: "link_check",
          message: (jobRunId) => ({ kind: "hourly", jobRunId }),
        },
      ],
    });
  } catch (error) {
    thrown = error;
  }
  expect(thrown).toBeInstanceOf(JobEnqueueError);
  const error = thrown as JobEnqueueError;
  expect(error.message).toContain("queue unavailable");
  expect(error.runIds).toHaveLength(1);
  expect(await getJobRun(db, error.runIds[0]!)).toMatchObject({
    status: "failed",
    error: "Couldn't queue job: queue unavailable",
  });
  expect((await getJobRun(db, error.runIds[0]!))?.finishedAt).toBeTruthy();
});
