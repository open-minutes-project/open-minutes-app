import { afterEach, beforeEach, expect, test } from "vitest";

import {
  claimMcpPlan,
  createMcpPlan,
  decideMcpPlan,
  finishMcpPlan,
  getMcpPlan,
  listMcpPlans,
  MAX_WAITING_PLANS,
  PLAN_APPROVAL_MS,
  PLAN_WAIT_MS,
} from "./index.ts";
import { createTestDatabase, type TestDatabase } from "./testing.ts";

const actor = { id: "admin", role: "admin" };
const start = new Date("2026-12-28T12:00:00.000Z");
const later = (ms: number) => new Date(start.getTime() + ms);

let testDb: TestDatabase;

beforeEach(async () => {
  testDb = await createTestDatabase();
  await testDb.d1
    .prepare(
      "INSERT INTO auth_user (id, name, email, email_verified, role, created_at, updated_at) VALUES ('admin', 'Owner', 'owner@example.org', 1, 'admin', '2026-01-01', '2026-01-01')",
    )
    .run();
});

afterEach(async () => {
  await testDb.dispose();
});

/**
 * Asks for a change.
 * @returns The waiting plan.
 */
async function propose() {
  const plan = await createMcpPlan(testDb.db, {
    clientId: "client",
    actor,
    steps: [{ tool: "update_body", input: { name: "private words" } }],
    digest: "digest",
    preview: [
      {
        tool: "update_body",
        title: "Edit a public body",
        targets: [{ id: "body_1", label: "Council", version: "v" }],
        fields: [],
        public: true,
        jobs: null,
        irreversible: null,
        cost: null,
      },
    ],
    now: start,
  });
  if (!plan) throw new Error("not saved");
  return plan;
}

const approve = { approve: true, digest: "digest", actor };

test("an approval is claimed once, then its outcome is kept", async () => {
  const { id } = await propose();
  const plan = await decideMcpPlan(testDb.db, id, { ...approve, now: start });
  expect(plan).toMatchObject({ status: "approved", decidedBy: "admin" });
  const claims = await Promise.all([
    claimMcpPlan(testDb.db, id, start),
    claimMcpPlan(testDb.db, id, start),
  ]);
  expect(claims.toSorted()).toEqual([false, true]);
  const results = [{ tool: "update_body", ok: true, result: { ok: true } }];
  await finishMcpPlan(testDb.db, plan!, {
    status: "succeeded",
    results,
    actor,
    now: start,
  });
  expect(await getMcpPlan(testDb.db, id)).toMatchObject({
    status: "succeeded",
    results,
  });
});

test("only the plan that was shown, still waiting, can be approved", async () => {
  const { id } = await propose();
  const other = { ...approve, digest: "another", now: start };
  expect(await decideMcpPlan(testDb.db, id, other)).toBeUndefined();
  const late = { ...approve, now: later(PLAN_WAIT_MS) };
  expect(await decideMcpPlan(testDb.db, id, late)).toBeUndefined();
  const no = { ...approve, approve: false, now: start };
  expect(await decideMcpPlan(testDb.db, id, no)).toMatchObject({
    status: "rejected",
  });
  expect(
    await decideMcpPlan(testDb.db, id, { ...approve, now: start }),
  ).toBeUndefined();
  expect(await claimMcpPlan(testDb.db, id, start)).toBe(false);
});

test("an approval runs out", async () => {
  const { id } = await propose();
  await decideMcpPlan(testDb.db, id, { ...approve, now: start });
  expect(await claimMcpPlan(testDb.db, id, later(PLAN_APPROVAL_MS))).toBe(
    false,
  );
});

test("a client can't pile up more than an admin could read", async () => {
  for (let i = 0; i < MAX_WAITING_PLANS; i++) {
    // oxlint-disable-next-line no-await-in-loop -- counted one by one
    await propose();
  }
  await expect(propose()).rejects.toThrow("not saved");
  expect(await listMcpPlans(testDb.db, true, start)).toHaveLength(
    MAX_WAITING_PLANS,
  );
  expect(await listMcpPlans(testDb.db, true, later(PLAN_WAIT_MS))).toEqual([]);
});

test("the audit trail says who, what and how it went, without the words", async () => {
  const { id } = await propose();
  await decideMcpPlan(testDb.db, id, { ...approve, now: start });
  const events = await testDb.db
    .selectFrom("audit_event")
    .selectAll()
    .where("target_id", "=", id)
    .execute();
  const text = JSON.stringify(events);
  for (const part of ["client", "admin", "update_body", "body_1", "approved"]) {
    expect(text).toContain(part);
  }
  expect(text).not.toContain("private words");
});
