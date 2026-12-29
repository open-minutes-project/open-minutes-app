import { MCP_ACCESS } from "@pma/auth/mcp";
import {
  buildDisconnectMcp,
  newTypeId,
  PLAN_APPROVAL_MS,
  PLAN_WAIT_MS,
} from "@pma/db";
import { createTestDatabase, type TestDatabase } from "@pma/db/testing";
import type { CompiledQuery } from "kysely";
import { afterEach, beforeEach, expect, test } from "vitest";

import { proposeChanges } from "./plans.ts";
import {
  addAdmin,
  approve,
  runPlan,
  testApp,
  use,
  type TestApp,
} from "./server.fixture.ts";
import { adminTools } from "./tools.ts";

const id = newTypeId("body");
const path = `/api/admin/bodies/${id}`;

let testDb: TestDatabase;
let app: TestApp;

beforeEach(async () => {
  testDb = await createTestDatabase();
  await addAdmin(testDb);
  app = testApp(testDb);
  app.answers[path] = { id, name: "Council", description: "Old" };
});

afterEach(async () => {
  await testDb.dispose();
});

/**
 * The requests that changed something.
 * @returns Them, in order.
 */
function changes() {
  return app.asAdmin.filter((r) => (r.method ?? "GET") !== "GET");
}

/**
 * Asks to edit the body.
 * @returns The plan's ID.
 */
async function ask(): Promise<string> {
  const { value } = await use(app, "update_body", { id, description: "New" });
  expect(value).toMatchObject({ status: "waiting for approval" });
  return String(value.planId);
}

/**
 * Moves the clock forward.
 * @param ms How far.
 * @returns Nothing.
 */
function wait(ms: number): void {
  const time = app.context.now().getTime() + ms;
  app.context.now = () => new Date(time);
}

test("asking changes nothing, and shows what would change", async () => {
  await ask();
  expect(changes()).toEqual([]);
  const { preview } = await testDb.db
    .selectFrom("mcp_plan")
    .select("preview")
    .executeTakeFirstOrThrow();
  expect(JSON.parse(preview)).toMatchObject([
    {
      targets: [{ id, label: "Public body: Council" }],
      fields: [{ name: "description", before: "Old", after: "New" }],
      public: true,
    },
  ]);
});

test("a meeting is shown with its page, public body and start", async () => {
  const meeting = newTypeId("meeting");
  const startAt = "2010-12-10T07:29:00.000Z";
  const timeZone = "America/Los_Angeles";
  const holder = { bodyName: "Council", placeName: "City of Springfield" };
  app.answers[`/api/admin/meetings/${meeting}`] = {
    ...holder,
    title: "Joint Meeting",
    startAt,
    endAt: null,
    timeZone,
    path: "/meetings/joint",
  };
  await use(app, "update_meeting", { id: meeting, time: "09:30" });
  const { preview } = await testDb.db
    .selectFrom("mcp_plan")
    .select("preview")
    .executeTakeFirstOrThrow();
  expect(JSON.parse(preview)).toMatchObject([
    {
      targets: [
        {
          name: "Joint Meeting",
          path: "/meetings/joint",
          meeting: { ...holder, startAt, timeZone },
        },
      ],
      fields: [{ name: "time", before: "23:29", after: "09:30" }],
      irreversible: null,
    },
  ]);
});

test("it runs only once approved, and a retry repeats nothing", async () => {
  const planId = await ask();
  await expect(runPlan(app, planId)).rejects.toThrow("still waiting");
  await approve(app, planId);
  const first = await runPlan(app, planId);
  expect(first).toMatchObject({ status: "succeeded" });
  const made = changes().length;
  expect(made).toBe(1);
  expect(await runPlan(app, planId)).toMatchObject({ status: "succeeded" });
  expect(changes()).toHaveLength(made);
});

test("a record that changed since stops everything", async () => {
  const planId = await ask();
  await approve(app, planId);
  app.answers[path] = { id, name: "Council", description: "Edited since" };
  await expect(runPlan(app, planId)).rejects.toThrow("A record changed");
  await expect(runPlan(app, planId)).rejects.toThrow("can't run");
  expect(changes()).toEqual([]);
});

test("neither a plan nor an approval lasts", async () => {
  const planId = await ask();
  wait(PLAN_WAIT_MS);
  await expect(approve(app, planId)).rejects.toThrow("not approved");
  await expect(runPlan(app, planId)).rejects.toThrow("ran out of time");
  const second = await ask();
  await approve(app, second);
  wait(PLAN_APPROVAL_MS);
  await expect(runPlan(app, second)).rejects.toThrow("approval ran out");
  expect(changes()).toEqual([]);
});

test("another app can't use the approval", async () => {
  const planId = await ask();
  await approve(app, planId);
  app.context.caller = { ...app.context.caller, clientId: "other" };
  await expect(runPlan(app, planId)).rejects.toThrow("No such change");
  expect(changes()).toEqual([]);
});

test("access and the approver are checked again when it runs", async () => {
  const planId = await ask();
  await approve(app, planId);
  const { caller } = app.context;
  app.context.caller = {
    ...caller,
    access: new Set(MCP_ACCESS.filter((a) => a !== "publish")),
  };
  await expect(runPlan(app, planId)).rejects.toThrow('"publish" access');
  app.context.caller = caller;
  await testDb.db
    .updateTable("auth_user")
    .set({ suspended_at: "2026-12-28T00:00:00.000Z" })
    .execute();
  await expect(runPlan(app, planId)).rejects.toThrow("no longer an admin");
  expect(changes()).toEqual([]);
});

test("disconnecting cancels what was approved", async () => {
  await testDb.d1.batch([
    testDb.d1.prepare(
      "INSERT INTO auth_oauth_client (id, client_id, redirect_uris) VALUES ('client', 'client', '[]')",
    ),
    testDb.d1.prepare(
      "INSERT INTO auth_oauth_consent (id, client_id, user_id, scopes, created_at, updated_at) VALUES ('consent', 'client', 'admin', '[]', '2026-12-28', '2026-12-28')",
    ),
  ]);
  const planId = await ask();
  await approve(app, planId);
  const gone = (await buildDisconnectMcp(
    testDb.db,
    "consent",
    { id: "admin", role: "admin" },
    "2026-12-28T12:01:00.000Z",
  )) as CompiledQuery[];
  await testDb.d1.batch(
    gone.map((q) => testDb.d1.prepare(q.sql).bind(...q.parameters)),
  );
  await expect(runPlan(app, planId)).rejects.toThrow("was cancelled");
});

test("a batch is checked whole, then stops at the first refusal", async () => {
  const context = { ...app.context, tools: adminTools };
  const edit = { tool: "update_body", input: { id, description: "New" } };
  await expect(
    proposeChanges([edit, { tool: "get_body", input: { id } }], context),
  ).rejects.toThrow("isn't a change");
  await expect(
    proposeChanges([edit, { tool: "update_body", input: {} }], context),
  ).rejects.toThrow("update_body: id");
  const { planId } = (await proposeChanges([edit, edit], context)) as {
    planId: string;
  };
  await approve(app, planId);
  expect(await runPlan(app, planId)).toMatchObject({
    results: [{ ok: true }, { ok: true }],
  });
  expect(changes()).toHaveLength(2);
});
