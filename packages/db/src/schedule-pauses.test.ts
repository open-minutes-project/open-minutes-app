import type { CompiledQuery } from "kysely";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";

import {
  buildAuditEvent,
  buildSetSchedulePause,
  createJobRun,
  getSchedulePage,
  isSchedulePaused,
  isSchedulePauseTarget,
  listSchedulePauses,
  type Db,
} from "./index.ts";
import { createTestDatabase, type TestDatabase } from "./testing.ts";

let testDb: TestDatabase;
let db: Db;
const admin = { id: "user-admin", role: "admin" };
const now = "2026-12-18T05:10:00.000Z";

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
  await db
    .deleteFrom("app_meta")
    .where("key", "like", "schedule_pause:%")
    .execute();
  await db.deleteFrom("job_run").execute();
  await db.deleteFrom("source").execute();
});

afterAll(async () => {
  await testDb.dispose();
});

/**
 * Runs compiled statements in one D1 batch.
 * @param statements The statements.
 * @returns Nothing.
 */
async function runAll(statements: readonly CompiledQuery[]): Promise<void> {
  await testDb.d1.batch(
    statements.map((s) => testDb.d1.prepare(s.sql).bind(...s.parameters)),
  );
}

test("pausing a schedule records who and when, and audits it", async () => {
  expect(await isSchedulePaused(db, "imports")).toBe(false);
  await runAll(
    buildSetSchedulePause(db, {
      target: "imports",
      paused: true,
      actor: admin,
      at: now,
    }),
  );
  expect(await isSchedulePaused(db, "imports")).toBe(true);
  expect(await isSchedulePaused(db, "link_check")).toBe(false);
  const pauses = await listSchedulePauses(db);
  expect(pauses.imports).toEqual({
    at: now,
    by: { id: admin.id, name: "Admin Person", email: "admin@example.org" },
  });
  expect(pauses.all).toBeNull();
  const audit = await db
    .selectFrom("audit_event")
    .select(["action", "target_id"])
    .where("target_id", "=", "schedule:imports")
    .orderBy("at", "desc")
    .executeTakeFirstOrThrow();
  expect(audit).toEqual({
    action: "schedule.pause",
    target_id: "schedule:imports",
  });

  await runAll(
    buildSetSchedulePause(db, {
      target: "imports",
      paused: false,
      actor: admin,
      at: now,
    }),
  );
  expect(await isSchedulePaused(db, "imports")).toBe(false);
});

test("pausing all scheduled work pauses every schedule", async () => {
  await runAll(
    buildSetSchedulePause(db, {
      target: "all",
      paused: true,
      actor: admin,
      at: now,
    }),
  );
  expect(await isSchedulePaused(db, "link_check")).toBe(true);
  expect(await isSchedulePaused(db, "backfills")).toBe(true);
  expect(isSchedulePauseTarget("all")).toBe(true);
  expect(isSchedulePauseTarget("everything")).toBe(false);
});

/**
 * Adds a source turned on and one turned off, and a scheduled import round
 * where one run succeeded and one failed.
 * @returns When the round was queued.
 */
async function seedRound(): Promise<string> {
  await db
    .insertInto("source")
    .values([
      {
        id: "source_01m9p2hwsaf1w89wtypbqdrsj0",
        plugin_id: "example",
        name: "On",
        enabled: 1,
      },
      {
        id: "source_01m9p2hwsheyatn14ev3dce6r0",
        plugin_id: "example",
        name: "Off",
        enabled: 0,
      },
    ])
    .execute();
  const round = "2026-12-18T04:00:00.000Z";
  for (const [id, status] of [
    ["source_01m9p2hwsaf1w89wtypbqdrsj0", "succeeded"],
    ["source_01m9p2hwsheyatn14ev3dce6r0", "failed"],
  ] as const) {
    // oxlint-disable-next-line no-await-in-loop -- two rows
    const runId = await createJobRun(testDb.d1, {
      kind: "import",
      trigger: "schedule",
      targetId: id,
      dedupKey: `import:${id}`,
      queuedAt: round,
    });
    // oxlint-disable-next-line no-await-in-loop -- see above
    await db
      .updateTable("job_run")
      .set({ status, finished_at: round })
      .where("id", "=", runId)
      .execute();
  }
  return round;
}

test("the Schedule page shows each schedule's last round, next run and pause", async () => {
  const round = await seedRound();
  await runAll(
    buildSetSchedulePause(db, {
      target: "link_check",
      paused: true,
      actor: admin,
      at: now,
    }),
  );
  const page = await getSchedulePage(db, new Date(now));
  const imports = page.schedules.find((s) => s.key === "imports");
  expect(imports).toMatchObject({
    nextRunAt: "2026-12-18T12:00:00.000Z",
    lastRun: { queuedAt: round, round: { succeeded: 1, failed: 1 } },
    pause: null,
  });
  expect(imports?.runsInNextDay).toHaveLength(4);
  const links = page.schedules.find((s) => s.key === "link_check");
  expect(links).toMatchObject({
    nextRunAt: "2026-12-18T05:30:00.000Z",
    runsInNextDay: [],
    lastRun: null,
    pause: { at: now },
  });
  expect(page.sourcesOn).toBe(1);
  expect(page.sourcesOff).toEqual([
    {
      id: "source_01m9p2hwsheyatn14ev3dce6r0",
      name: "Off",
      at: null,
      by: null,
    },
  ]);
});

test("the Schedule page says who last turned a source off", async () => {
  await db
    .insertInto("source")
    .values({
      id: "source_01m9p2hwsheyatn14ev3dce6r0",
      plugin_id: "example",
      name: "Off",
      enabled: 0,
    })
    .execute();
  for (const at of ["2026-12-17T10:00:00.000Z", now]) {
    // oxlint-disable-next-line no-await-in-loop -- two rows, in order
    await runAll([
      buildAuditEvent(db, {
        actor: admin,
        action: "source.pause",
        targetId: "source_01m9p2hwsheyatn14ev3dce6r0",
        now: at,
      }),
    ]);
  }
  const page = await getSchedulePage(db, new Date(now));
  expect(page.sourcesOff).toEqual([
    {
      id: "source_01m9p2hwsheyatn14ev3dce6r0",
      name: "Off",
      at: now,
      by: { name: "Admin Person", email: "admin@example.org" },
    },
  ]);
});
