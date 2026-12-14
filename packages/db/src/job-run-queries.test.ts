import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";

import {
  claimJobRun,
  completeJobRun,
  createJobRun,
  failJobRun,
  getJobRun,
  jobDedupKeyForImport,
  LINK_CHECK_DEDUP_KEY,
  listCurrentJobRuns,
  listRecentJobRuns,
  type Db,
} from "./index.ts";
import { createTestDatabase, type TestDatabase } from "./testing.ts";

let testDb: TestDatabase;
let db: Db;
const admin = { id: "user-admin", role: "admin" };
const now = "2026-12-14T12:00:00.000Z";
const later = "2026-12-14T12:01:00.000Z";
const finished = "2026-12-14T12:02:00.000Z";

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

test("records the resulting import run on the job", async () => {
  const sourceId = "source_01m9pc00000000000000000aa";
  const importId = "import_run_01m9pc00000000000000000aa";
  await db
    .insertInto("source")
    .values({ id: sourceId, plugin_id: "example", name: "Example" })
    .execute();
  await db
    .insertInto("import_run")
    .values({
      id: importId,
      source_id: sourceId,
      trigger: "manual",
      plugin_id: "example",
      plugin_version: "1",
      started_at: later,
    })
    .execute();
  const jobId = await createJobRun(testDb.d1, {
    kind: "import",
    trigger: "manual",
    requestedBy: admin,
    targetId: sourceId,
    dedupKey: jobDedupKeyForImport(sourceId),
    queuedAt: now,
  });
  await claimJobRun(db, jobId, later);
  expect(
    await failJobRun(db, jobId, {
      error: "Listing failed",
      summary: { meetingsListed: 0 },
      importRunId: importId,
      at: finished,
    }),
  ).toBe(true);
  expect(await getJobRun(db, jobId)).toMatchObject({
    status: "failed",
    importRunId: importId,
    summary: { meetingsListed: 0 },
  });
});

test("lists active runs oldest first and recent terminal runs newest first", async () => {
  const older = await createJobRun(testDb.d1, {
    kind: "import",
    trigger: "schedule",
    targetId: "source_1",
    dedupKey: jobDedupKeyForImport("source_1"),
    queuedAt: now,
  });
  const newer = await createJobRun(testDb.d1, {
    kind: "import",
    trigger: "schedule",
    targetId: "source_2",
    dedupKey: jobDedupKeyForImport("source_2"),
    queuedAt: later,
  });
  const recent = await createJobRun(testDb.d1, {
    kind: "link_check",
    trigger: "schedule",
    dedupKey: LINK_CHECK_DEDUP_KEY,
    queuedAt: later,
  });
  await claimJobRun(db, recent, later);
  await completeJobRun(db, recent, {
    status: "succeeded",
    summary: { checked: 3 },
    at: finished,
  });

  expect((await listCurrentJobRuns(db)).map((run) => run.id)).toStrictEqual([
    older,
    newer,
  ]);
  expect(await listCurrentJobRuns(db, { kind: "link_check" })).toStrictEqual(
    [],
  );
  expect((await listRecentJobRuns(db)).map((run) => run.id)).toStrictEqual([
    recent,
  ]);
  expect(await listRecentJobRuns(db, { kind: "import" })).toStrictEqual([]);
});

test("returns missing for unknown run IDs", async () => {
  const id = "job_run_01m9pc00000000000000000aa";
  expect(await getJobRun(db, id)).toBeUndefined();
  expect(await claimJobRun(db, id, now)).toBe("missing");
});
