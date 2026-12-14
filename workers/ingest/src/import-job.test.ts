import {
  claimJobRun,
  createJobRun,
  getJobRun,
  jobDedupKeyForImport,
} from "@pma/db";
import { afterEach, expect, it } from "vitest";

import { runImport } from "./run.ts";
import { createHarness, DECEMBER, type Harness } from "./test-harness.ts";

let h: Harness;

afterEach(async () => {
  await h?.dispose();
});

/**
 * Creates and claims an import job for the harness source.
 * @param harness The test world.
 * @returns The job run ID.
 */
async function claimedImportJob(harness: Harness): Promise<string> {
  const id = await createJobRun(harness.d1, {
    kind: "import",
    trigger: "schedule",
    targetId: harness.sourceId,
    dedupKey: jobDedupKeyForImport(harness.sourceId),
    queuedAt: harness.now,
  });
  expect(await claimJobRun(harness.db, id, harness.now)).toBe("claimed");
  return id;
}

it("mirrors a succeeded import and links its import_run", async () => {
  h = await createHarness();
  const jobId = await claimedImportJob(h);
  const summary = await runImport(h.deps(), {
    sourceId: h.sourceId,
    trigger: "schedule",
    range: DECEMBER,
    jobRunId: jobId,
  });
  expect(await getJobRun(h.db, jobId)).toMatchObject({
    status: "succeeded",
    importRunId: summary.runId,
    summary: {
      runId: summary.runId,
      meetingsListed: 5,
      meetingsCreated: 5,
      meetingsFailed: 0,
    },
    error: null,
    finishedAt: new Date(h.now).toISOString(),
  });
});

it("mirrors a partial import and keeps its readable reason", async () => {
  h = await createHarness();
  const jobId = await claimedImportJob(h);
  const summary = await runImport(
    { ...h.deps(), timeBudgetMs: 0 },
    {
      sourceId: h.sourceId,
      trigger: "schedule",
      range: DECEMBER,
      jobRunId: jobId,
    },
  );
  const job = await getJobRun(h.db, jobId);
  expect(job).toMatchObject({
    status: "partial",
    importRunId: summary.runId,
    summary: { meetingsDeferred: 5 },
  });
  expect(job?.error).toContain("time budget");
});

it("mirrors a failed import and retains its import_run detail", async () => {
  h = await createHarness();
  h.responses.clear();
  const jobId = await claimedImportJob(h);
  const summary = await runImport(h.deps(), {
    sourceId: h.sourceId,
    trigger: "schedule",
    range: DECEMBER,
    jobRunId: jobId,
  });
  const job = await getJobRun(h.db, jobId);
  expect(job).toMatchObject({
    status: "failed",
    importRunId: summary.runId,
    summary: { status: "failed" },
  });
  expect(job?.error).toBeTruthy();
});
