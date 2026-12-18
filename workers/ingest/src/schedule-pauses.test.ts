import { readFileSync } from "node:fs";
import { join } from "node:path";

import {
  buildSetSchedulePause,
  createDb,
  newTypeId,
  SCHEDULES,
  type SchedulePauseTarget,
} from "@pma/db";
import { createTestDatabase, type TestDatabase } from "@pma/db/testing";
import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";

import {
  runScheduledJobs,
  runScheduledLinkCheck,
  type ImportMessage,
} from "./job-scheduler.ts";

const now = new Date("2026-12-14T12:00:00.000Z");
const admin = { id: "user-pauser", role: "admin" };
const source = newTypeId("source");

let testDb: TestDatabase;

beforeAll(async () => {
  testDb = await createTestDatabase();
  const db = createDb(testDb.d1);
  await db.updateTable("source").set({ enabled: 0 }).execute();
  await db
    .insertInto("source")
    .values({ id: source, plugin_id: "example", name: "A", enabled: 1 })
    .execute();
  await db
    .insertInto("auth_user")
    .values({
      id: admin.id,
      name: "Admin",
      email: "pauser@example.org",
      role: "admin",
      created_at: now.toISOString(),
      updated_at: now.toISOString(),
    })
    .execute();
});

beforeEach(async () => {
  const db = createDb(testDb.d1);
  await db.deleteFrom("job_run").execute();
  await db
    .deleteFrom("app_meta")
    .where("key", "like", "schedule_pause:%")
    .execute();
});

afterAll(async () => {
  await testDb.dispose();
});

/**
 * Pauses a switch.
 * @param target The switch.
 * @returns Nothing.
 */
async function pause(target: SchedulePauseTarget): Promise<void> {
  const statements = buildSetSchedulePause(createDb(testDb.d1), {
    target,
    paused: true,
    actor: admin,
    at: now.toISOString(),
  });
  await testDb.d1.batch(
    statements.map((s) => testDb.d1.prepare(s.sql).bind(...s.parameters)),
  );
}

/**
 * Runs the scheduled jobs against a queue that keeps what it's sent.
 * @returns The messages sent.
 */
async function schedule(): Promise<ImportMessage[]> {
  const sent: ImportMessage[] = [];
  const queue = {
    sendBatch: (batch: { body: ImportMessage }[]) => {
      sent.push(...batch.map((m) => m.body));
      return Promise.resolve();
    },
  } as unknown as Queue<ImportMessage>;
  await runScheduledJobs({ DB: testDb.d1, IMPORT_QUEUE: queue }, now);
  return sent;
}

/**
 * A link check that must not run.
 * @returns A rejection.
 */
const run = (): Promise<never> => Promise.reject(new Error("ran"));

it("skips paused imports but still searches for transcripts", async () => {
  await pause("imports");
  expect(await schedule()).toEqual([
    { kind: "captions", jobRunId: expect.any(String) },
  ]);
});

it("skips the transcript search on its own switch", async () => {
  await pause("transcript_scan");
  expect(await schedule()).toEqual([
    { sourceId: source, trigger: "schedule", jobRunId: expect.any(String) },
  ]);
});

it("queues nothing while all scheduled work is paused", async () => {
  await pause("all");
  expect(await schedule()).toEqual([]);
  expect(await runScheduledLinkCheck({ DB: testDb.d1 }, now, run)).toBeNull();
  const runs = await createDb(testDb.d1)
    .selectFrom("job_run")
    .select("id")
    .execute();
  expect(runs).toEqual([]);
});

/**
 * The crons in the Worker's wrangler.jsonc.
 * @returns Its cron strings.
 */
function configuredCrons(): string[] {
  const config = readFileSync(
    join(import.meta.dirname, "..", "wrangler.jsonc"),
    "utf8",
  );
  const [, crons = ""] = /"crons":\s*\[([^\]]*)\]/u.exec(config) ?? [];
  return [...crons.matchAll(/"([^"]+)"/gu)].map((m) => m[1] ?? "");
}

it("lists the same crons as the Worker's config", () => {
  expect(new Set(configuredCrons())).toEqual(
    new Set(SCHEDULES.flatMap((s) => s.crons)),
  );
});
