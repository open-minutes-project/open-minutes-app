import {
  getBackfill,
  getJobRun,
  startBackfill,
  type BackfillChunkMessage,
} from "@pma/db";
import { afterEach, expect, it } from "vitest";

import {
  queueDueRechecks,
  queueIdleBackfills,
  runBackfillChunk,
  type BackfillEnv,
} from "./backfill-jobs.ts";
import { createHarness, type Harness } from "./test-harness.ts";

let h: Harness;

afterEach(async () => {
  await h?.dispose();
});

const admin = { id: "user-backfill", role: "admin" };

const LISTING = "https://meetings.example.gov/api/meetings";

/**
 * Serves the example source's listing for a range: December's meetings when
 * it includes December, else none.
 * @param harness The test world.
 * @param range The dates the plugin asks for.
 * @param range.from The first date.
 * @param range.to The last date.
 */
function serveListing(
  harness: Harness,
  range: { from: string; to: string },
): void {
  const december = harness.responses.get(
    `${LISTING}?from=2026-12-01&to=2026-12-31`,
  )!;
  harness.responses.set(
    `${LISTING}?from=${range.from}&to=${range.to}`,
    range.to >= "2026-12-01"
      ? december
      : { body: '{"meetings":[]}', mediaType: "application/json" },
  );
}

/**
 * Sets up a backfill of the example source's December and a queue that
 * keeps what it's sent.
 * @param harness The test world.
 * @returns The backfill, the environment and what was sent.
 */
async function setUp(harness: Harness): Promise<{
  id: string;
  env: BackfillEnv;
  sent: { body: BackfillChunkMessage; delaySeconds: number | undefined }[];
}> {
  await harness.db
    .insertInto("auth_user")
    .values({
      id: admin.id,
      name: "Admin",
      email: "backfill@example.org",
      role: "admin",
      created_at: harness.now,
      updated_at: harness.now,
    })
    .execute();
  // Only this test's backfill: not the seeded sources' own.
  await harness.db.deleteFrom("source_backfill").execute();
  const id = await startBackfill(harness.d1, harness.db, {
    sourceId: harness.sourceId,
    range: { from: "2026-11-01", to: "2026-12-31" },
    actor: admin,
    now: harness.now,
  });
  const sent: {
    body: BackfillChunkMessage;
    delaySeconds: number | undefined;
  }[] = [];
  const env: BackfillEnv = {
    DB: harness.d1,
    IMPORT_QUEUE: {
      send(body, options) {
        sent.push({ body, delaySeconds: options?.delaySeconds });
        return Promise.resolve();
      },
    },
  };
  return { id, env, sent };
}

/**
 * Checks that a backfill's chunk is linked to it and doesn't stand for the
 * source's routine runs.
 * @param harness The test world.
 * @param backfillId The backfill.
 * @param runId One of its chunks' import runs.
 */
async function expectApart(
  harness: Harness,
  backfillId: string,
  runId: string,
): Promise<void> {
  const source = await harness.db
    .selectFrom("source")
    .select(["last_run_id", "last_success_run_id", "earliest_date"])
    .where("id", "=", harness.sourceId)
    .executeTakeFirstOrThrow();
  expect(source).toStrictEqual({
    last_run_id: null,
    last_success_run_id: null,
    earliest_date: "2026-11-01",
  });
  const run = await harness.db
    .selectFrom("import_run")
    .select("backfill_id")
    .where("id", "=", runId)
    .executeTakeFirstOrThrow();
  expect(run.backfill_id).toBe(backfillId);
}

it("imports a backfill in chunks, newest first, then finishes", async () => {
  h = await createHarness();
  const { id, env, sent } = await setUp(h);
  // Thirty days a chunk: December, then November.
  await h.db
    .updateTable("source_backfill")
    .set({ chunk_days: 31 })
    .where("id", "=", id)
    .execute();
  await queueIdleBackfills(env, new Date(h.now));
  expect(sent.map((m) => m.body.range)).toStrictEqual([
    { from: "2026-12-01", to: "2026-12-31" },
  ]);
  const deps = { ...h.deps(), timeBudgetMs: 60_000 };
  const first = await runBackfillChunk(env, deps, sent[0]!.body);
  serveListing(h, sent[1]!.body.range);
  expect(first).toMatchObject({ status: "succeeded", meetingsCreated: 5 });
  expect(sent[1]).toMatchObject({
    body: { range: { to: "2026-11-30" } },
    delaySeconds: 120,
  });
  // A quick chunk doubles the next one.
  expect((await getBackfill(h.db, id))?.chunk_days).toBe(62);
  await runBackfillChunk(env, deps, sent[1]!.body);
  expect(await getBackfill(h.db, id)).toMatchObject({
    status: "done",
    cursor: "2026-10-31",
    chunks_done: 2,
    meetings_created: 5,
  });
  expect(sent).toHaveLength(2);
  await expectApart(h, id, first!.runId);
  expect(await getJobRun(h.db, sent[0]!.body.jobRunId)).toMatchObject({
    status: "succeeded",
  });
});

it("halves a chunk that runs out of time and tries it again", async () => {
  h = await createHarness();
  const { id, env, sent } = await setUp(h);
  await queueIdleBackfills(env, new Date(h.now));
  serveListing(h, sent[0]!.body.range);
  await runBackfillChunk(env, { ...h.deps(), timeBudgetMs: 0 }, sent[0]!.body);
  expect(await getBackfill(h.db, id)).toMatchObject({
    status: "active",
    cursor: "2026-12-31",
    chunk_days: 45,
    chunks_done: 0,
  });
  expect(sent[1]?.body.range).toStrictEqual({
    from: "2026-11-17",
    to: "2026-12-31",
  });
});

it("doesn't queue the next chunk of a paused backfill", async () => {
  h = await createHarness();
  const { id, env, sent } = await setUp(h);
  await h.db
    .updateTable("source_backfill")
    .set({ chunk_days: 31 })
    .where("id", "=", id)
    .execute();
  await queueIdleBackfills(env, new Date(h.now));
  await h.db
    .updateTable("source_backfill")
    .set({ status: "paused" })
    .where("id", "=", id)
    .execute();
  serveListing(h, sent[0]!.body.range);
  await runBackfillChunk(env, h.deps(), sent[0]!.body);
  expect(sent).toHaveLength(1);
  expect(await getBackfill(h.db, id)).toMatchObject({
    status: "paused",
    cursor: "2026-11-30",
  });
  expect(await queueIdleBackfills(env, new Date(h.now))).toStrictEqual([]);
});

it("waits while backfills are paused, then picks up where it stopped", async () => {
  h = await createHarness();
  const { id, env, sent } = await setUp(h);
  await h.db
    .updateTable("source_backfill")
    .set({ chunk_days: 31 })
    .where("id", "=", id)
    .execute();
  await queueIdleBackfills(env, new Date(h.now));
  await h.db
    .insertInto("app_meta")
    .values({
      key: "schedule_pause:backfills",
      value: JSON.stringify({ at: h.now, by: admin.id }),
    })
    .execute();
  serveListing(h, sent[0]!.body.range);
  await runBackfillChunk(env, h.deps(), sent[0]!.body);
  expect(sent).toHaveLength(1);
  const run = await h.db
    .selectFrom("job_run")
    .select(["status", "deadline_at", "log"])
    .where("kind", "=", "backfill")
    .executeTakeFirstOrThrow();
  expect(run).toMatchObject({ status: "running", deadline_at: null });
  expect(run.log).toContain("Waiting: backfills are paused");
  expect(await queueIdleBackfills(env, new Date(h.now))).toStrictEqual([]);

  await h.db
    .deleteFrom("app_meta")
    .where("key", "=", "schedule_pause:backfills")
    .execute();
  expect(await queueIdleBackfills(env, new Date(h.now))).toHaveLength(1);
  expect((await getBackfill(h.db, id))?.status).toBe("active");
});

it("queues a weekly recheck of older meetings, unless backfills are paused", async () => {
  h = await createHarness();
  const { id, env, sent } = await setUp(h);
  await h.db.deleteFrom("source_backfill").where("id", "=", id).execute();
  await h.db
    .updateTable("source")
    .set({ last_success_at: h.now, earliest_date: "2026-01-01" })
    .where("id", "=", h.sourceId)
    .execute();
  const now = new Date("2026-12-28T12:00:00.000Z");
  const pause = { key: "schedule_pause:backfills", value: "{}" };
  await h.db.insertInto("app_meta").values(pause).execute();
  expect(await queueDueRechecks(env, now)).toStrictEqual([]);
  await h.db.deleteFrom("app_meta").where("key", "=", pause.key).execute();
  expect(await queueDueRechecks(env, now)).toHaveLength(1);
  expect(sent[0]!.body).toMatchObject({
    sourceId: h.sourceId,
    range: { from: "2026-08-30", to: "2026-11-27" },
  });
  expect(await queueDueRechecks(env, now)).toStrictEqual([]);
});
