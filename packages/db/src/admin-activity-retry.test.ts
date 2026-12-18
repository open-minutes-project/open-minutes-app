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
  getActivityDetail,
  jobDedupKeyForImport,
  RETRY_ALREADY_ACTIVE,
} from "./index.ts";

let fixture: BackgroundWorkFixture;

beforeAll(async () => {
  fixture = await createBackgroundWorkFixture();
});

beforeEach(async () => {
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

test("holds back Retry while the same work is already queued", async () => {
  const seeded = await seedBackgroundWork(fixture);
  const failed = await failedImport(seeded.sourceB, "2026-12-14T11:00:00.000Z");
  expect((await getActivityDetail(fixture.db, failed))?.actions.retry).toBe(
    null,
  );
  await createJobRun(fixture.testDb.d1, {
    kind: "import",
    trigger: "manual",
    targetId: seeded.sourceB,
    requestedBy: fixture.admin,
    dedupKey: jobDedupKeyForImport(seeded.sourceB),
    queuedAt: fixture.now.toISOString(),
  });
  expect((await getActivityDetail(fixture.db, failed))?.actions).toEqual({
    retry: RETRY_ALREADY_ACTIVE,
    cancel: "This run has already finished.",
    markFailed: "This run has already finished.",
  });
});
