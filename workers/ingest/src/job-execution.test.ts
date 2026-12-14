import { claimJobRun, completeJobRun, createJobRun, getJobRun } from "@pma/db";
import { afterEach, expect, it } from "vitest";

import { executeClaimedJob } from "./job-execution.ts";
import {
  finishLinkCheckJobRun,
  finishTranscriptScanJobRun,
} from "./job-runs.ts";
import { createHarness, type Harness } from "./test-harness.ts";

const now = "2026-12-14T12:00:00.000Z";
let h: Harness;

afterEach(async () => {
  await h?.dispose();
});

/**
 * Creates a queued link check for the harness database.
 * @param key The deduplication key.
 * @returns The job run ID.
 */
async function queuedLinkJob(key: string): Promise<string> {
  return await createJobRun(h.d1, {
    kind: "link_check",
    trigger: "schedule",
    dedupKey: key,
    queuedAt: now,
  });
}

it("runs once, then ignores a retried message for the terminal run", async () => {
  h = await createHarness();
  const id = await queuedLinkJob("retry-test");
  let calls = 0;
  const finish = async (value: { checked: number }, at: string) => {
    await completeJobRun(h.db, id, { status: "succeeded", summary: value, at });
  };
  const first = await executeClaimedJob(
    h.db,
    id,
    () => new Date(now),
    () => {
      calls += 1;
      return Promise.resolve({ checked: 2 });
    },
    finish,
  );
  expect(first).toEqual({ checked: 2 });
  const settled = await getJobRun(h.db, id);
  expect(settled).toMatchObject({
    status: "succeeded",
    startedAt: now,
    finishedAt: now,
    summary: { checked: 2 },
  });
  const retried = await executeClaimedJob(
    h.db,
    id,
    () => new Date("2026-12-14T13:00:00.000Z"),
    () => {
      calls += 1;
      return Promise.resolve({ checked: 99 });
    },
    finish,
  );
  expect(retried).toBeNull();
  expect(calls).toBe(1);
  expect(await getJobRun(h.db, id)).toStrictEqual(settled);
});

it("fails a thrown job and leaves the failure terminal on retry", async () => {
  h = await createHarness();
  const id = await queuedLinkJob("failure-test");
  await expect(
    executeClaimedJob(
      h.db,
      id,
      () => new Date(now),
      () => Promise.reject(new Error("network down")),
      async () => {},
    ),
  ).rejects.toThrow("network down");
  const failed = await getJobRun(h.db, id);
  expect(failed).toMatchObject({
    status: "failed",
    error: "network down",
    startedAt: now,
    finishedAt: now,
  });
  let calls = 0;
  expect(
    await executeClaimedJob(
      h.db,
      id,
      () => new Date("2026-12-14T13:00:00.000Z"),
      () => {
        calls += 1;
        return Promise.resolve("unexpected");
      },
      async () => {},
    ),
  ).toBeNull();
  expect(calls).toBe(0);
  expect(await getJobRun(h.db, id)).toStrictEqual(failed);
});

it("resumes a running job after an interrupted Worker attempt", async () => {
  h = await createHarness();
  const id = await queuedLinkJob("resume-test");
  expect(await claimJobRun(h.db, id, now)).toBe("claimed");
  const later = "2026-12-14T12:05:00.000Z";
  const result = await executeClaimedJob(
    h.db,
    id,
    () => new Date(later),
    () => Promise.resolve({ checked: 3 }),
    async (value, at) => {
      await completeJobRun(h.db, id, {
        status: "succeeded",
        summary: value,
        at,
      });
    },
  );
  expect(result).toEqual({ checked: 3 });
  expect(await getJobRun(h.db, id)).toMatchObject({
    status: "succeeded",
    startedAt: now,
    finishedAt: later,
  });
});

it("finishes a link check with its status, summary and error", async () => {
  h = await createHarness();
  const linkId = await createJobRun(h.d1, {
    kind: "link_check",
    trigger: "schedule",
    dedupKey: "link-finish-test",
    queuedAt: now,
    status: "running",
    startedAt: now,
  });
  await finishLinkCheckJobRun(
    h.db,
    linkId,
    {
      checked: 2,
      broken: 1,
      archived: 1,
      saveRequests: 1,
      errors: [{ url: "https://example.gov/a", message: "HTTP 503" }],
    },
    now,
  );
  expect(await getJobRun(h.db, linkId)).toMatchObject({
    status: "partial",
    summary: { checked: 2, broken: 1, archived: 1, saveRequests: 1 },
    error: "https://example.gov/a: HTTP 503",
  });
});

it("finishes a transcript scan with its aggregate summary", async () => {
  h = await createHarness();
  const scanId = await createJobRun(h.d1, {
    kind: "transcript_scan",
    trigger: "schedule",
    dedupKey: "scan-finish-test",
    queuedAt: now,
    status: "running",
    startedAt: now,
  });
  await finishTranscriptScanJobRun(
    h.db,
    scanId,
    {
      checked: 1,
      imported: 1,
      failed: 0,
      started: [],
      paused: null,
      recordings: { channels: 0, linked: 0, failed: 0 },
      backfill: { matched: 0, unmatched: 0, transcripts: 0 },
    },
    now,
  );
  expect(await getJobRun(h.db, scanId)).toMatchObject({
    status: "succeeded",
    summary: {
      captions: { checked: 1, imported: 1, failed: 0 },
      whisper: { started: [], paused: null },
    },
    error: null,
  });
});
