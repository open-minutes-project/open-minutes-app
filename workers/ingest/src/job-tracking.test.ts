import {
  claimJobRun,
  createJobRun,
  getJobRun,
  jobDedupKeyForImport,
  LINK_CHECK_DEDUP_KEY,
  requestJobRunCancel,
} from "@pma/db";
import type { PluginFetch } from "@pma/source-sdk";
import { afterEach, beforeEach, expect, it } from "vitest";

import { afterImport } from "./after-import.ts";
import { runLinkChecks } from "./links.ts";
import { runImport } from "./run.ts";
import { createHarness, DECEMBER, type Harness } from "./test-harness.ts";

const admin = { id: "user-tracking-admin", role: "admin" };
let h: Harness;

beforeEach(async () => {
  h = await createHarness();
  await h.db
    .insertInto("auth_user")
    .values({
      id: admin.id,
      name: "Tracking Admin",
      email: "tracking@example.org",
      role: admin.role,
      created_at: h.now,
      updated_at: h.now,
    })
    .execute();
});

afterEach(async () => {
  await h.dispose();
});

/**
 * Creates and claims a manual import run for the harness's source.
 * @returns The run ID.
 */
async function claimedImport(): Promise<string> {
  const id = await createJobRun(h.d1, {
    kind: "import",
    trigger: "manual",
    targetId: h.sourceId,
    requestedBy: admin,
    dedupKey: jobDedupKeyForImport(h.sourceId),
    queuedAt: h.now,
  });
  await claimJobRun(h.db, id, h.now);
  return id;
}

/**
 * Lists a run's children.
 * @param parentId The run.
 * @returns Each child's kind, status and trigger.
 */
async function childrenOf(
  parentId: string,
): Promise<{ kind: string; status: string; trigger: string }[]> {
  return await h.db
    .selectFrom("job_run")
    .select(["kind", "status", "trigger"])
    .where("parent_id", "=", parentId)
    .orderBy("kind")
    .execute();
}

it("stops an import between meetings when an admin asks", async () => {
  const jobRunId = await claimedImport();
  await requestJobRunCancel(h.d1, h.db, {
    id: jobRunId,
    actor: admin,
    at: h.now,
  });
  let tick = Date.parse(h.now);
  const deps = {
    ...h.deps(),
    now: () => new Date((tick += 60_000)),
  };
  const summary = await runImport(deps, {
    sourceId: h.sourceId,
    trigger: "manual",
    range: DECEMBER,
    jobRunId,
  });
  expect(summary.meetingsCreated).toBeLessThan(summary.meetingsListed);
  expect(summary.errors.at(-1)?.message).toMatch(/stopped by an admin/u);
  expect((await getJobRun(h.db, jobRunId))?.status).toBe("cancelled");
});

/**
 * The Wayback Machine, answering that no page was archived.
 * @returns An empty availability answer.
 */
const network: PluginFetch = () =>
  Promise.resolve(Response.json({ archived_snapshots: {} }));

it("records the Archive lookups as a run under the link check", async () => {
  const jobRunId = await createJobRun(h.d1, {
    kind: "link_check",
    trigger: "schedule",
    dedupKey: LINK_CHECK_DEDUP_KEY,
    queuedAt: h.now,
    status: "running",
    startedAt: h.now,
  });
  await runLinkChecks({
    db: h.db,
    fetch: network,
    clock: { now: () => 0, sleep: () => Promise.resolve() },
    now: () => new Date(h.now),
    jobRunId,
  });
  expect(await childrenOf(jobRunId)).toStrictEqual([
    { kind: "wayback", status: "succeeded", trigger: "schedule" },
  ]);
});

it("records alerts and notices as runs under the import", async () => {
  const jobRunId = await claimedImport();
  const summary = await runImport(h.deps(), {
    sourceId: h.sourceId,
    trigger: "manual",
    range: DECEMBER,
    jobRunId,
  });
  const sent: unknown[] = [];
  const email = {
    send: (message: unknown) => {
      sent.push(message);
      return Promise.resolve({ messageId: "sent" });
    },
  } as unknown as SendEmail;
  await afterImport(
    {
      EMAIL: email,
      SITE_URL: "https://example.org",
      ALERTS_FROM: "alerts@example.org",
      NOTICES_FROM: "notices@example.org",
    },
    h.db,
    summary.runId,
    jobRunId,
  );
  expect(await childrenOf(jobRunId)).toStrictEqual([
    { kind: "alerts", status: "succeeded", trigger: "manual" },
    { kind: "notices", status: "succeeded", trigger: "manual" },
  ]);
});
