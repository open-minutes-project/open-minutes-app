import { expect, test } from "vitest";

import { jobRunActions } from "./index.ts";

test("offers Retry for failed runs and Cancel for queued ones", () => {
  const base = {
    targetId: "source_x",
    summary: {},
    parentId: null,
    cancelRequestedAt: null,
    stuck: false,
  };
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
  ).toBeNull();
  expect(
    jobRunActions({ ...base, kind: "link_check", status: "running" }).cancel,
  ).toMatch(/once it has started/u);
  expect(
    jobRunActions({ ...base, targetId: null, kind: "import", status: "failed" })
      .retry,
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

test("offers Mark failed for stuck runs only, and no Retry for a part", () => {
  const base = {
    kind: "transcription" as const,
    targetId: "recording_x",
    summary: {},
    parentId: null,
    cancelRequestedAt: null,
    stuck: false,
  };
  expect(
    jobRunActions({ ...base, status: "running", stuck: true }).markFailed,
  ).toBeNull();
  expect(jobRunActions({ ...base, status: "running" }).markFailed).toMatch(
    /still reporting/u,
  );
  expect(
    jobRunActions({ ...base, status: "failed", parentId: "job_run_x" }).retry,
  ).toMatch(/part of another run/u);
});
