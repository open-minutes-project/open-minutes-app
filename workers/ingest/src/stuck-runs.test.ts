/** A run that dies must not block the same scheduled work for good. */
import {
  claimJobRun,
  createDb,
  createJobRun,
  jobDedupKeyForImport,
  jobQuietDeadline,
  LINK_CHECK_DEDUP_KEY,
  newTypeId,
  STUCK_RUN_ERROR,
} from "@pma/db";
import { createTestDatabase, type TestDatabase } from "@pma/db/testing";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  expect,
  it,
  vi,
} from "vitest";

import { RETRY_WAITS } from "./d1-retry.ts";
import type { HourlySummary } from "./hourly.ts";
import { runScheduledJobs, runScheduledLinkCheck } from "./job-scheduler.ts";

const started = "2026-12-23T15:30:00.000Z";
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
});

beforeEach(async () => {
  await createDb(testDb.d1).deleteFrom("job_run").execute();
});

afterEach(() => {
  vi.restoreAllMocks();
});

afterAll(async () => {
  await testDb.dispose();
});

const overloaded =
  "D1_ERROR: D1 DB is overloaded. Too many resources consumed within a 10 second window.";

/**
 * Crashes a link check while D1 refuses to record job run changes, without
 * waiting between tries.
 * @param refusals How many writes D1 refuses.
 * @param reason D1's error.
 * @returns How many times the failure was written.
 */
async function crashLinkCheck(
  refusals: number,
  reason = overloaded,
): Promise<number> {
  const { setTimeout: realTimeout } = globalThis;
  // Only the waits between tries: the local D1 sets timers of its own.
  vi.spyOn(globalThis, "setTimeout").mockImplementation(((
    run: () => void,
    wait?: number,
    ...rest: []
  ) =>
    realTimeout(
      run,
      RETRY_WAITS.includes(wait ?? 0) ? 0 : wait,
      ...rest,
    )) as typeof setTimeout);
  let crashed = false;
  let writes = 0;
  const d1 = new Proxy(testDb.d1, {
    get(target, property) {
      const value: unknown = Reflect.get(target, property);
      if (typeof value !== "function") return value;
      if (property !== "prepare") return value.bind(target);
      return (query: string) => {
        if (crashed && query.startsWith('update "job_run"')) {
          writes += 1;
          if (writes <= refusals) throw new Error(reason);
        }
        return target.prepare(query);
      };
    },
  });
  await expect(
    runScheduledLinkCheck({ DB: d1 }, new Date(started), () => {
      crashed = true;
      return Promise.reject(new Error("The check crashed"));
    }),
  ).rejects.toThrow(Number.isFinite(refusals) ? "The check crashed" : reason);
  return writes;
}

/**
 * The only link check's row.
 * @returns Its status and error.
 */
function onlyRun() {
  return createDb(testDb.d1)
    .selectFrom("job_run")
    .select(["status", "error"])
    .executeTakeFirstOrThrow();
}

/**
 * Starts a link check that never finishes, as when its Worker is killed.
 * @returns The run ID.
 */
function deadLinkCheck(): Promise<string> {
  return createJobRun(testDb.d1, {
    kind: "link_check",
    trigger: "schedule",
    dedupKey: LINK_CHECK_DEDUP_KEY,
    queuedAt: started,
    status: "running",
    startedAt: started,
  });
}

/**
 * Runs the hourly link check with nothing to do.
 * @param at When.
 * @returns Its summary, or null when another holds its place.
 */
function linkCheck(at: string): Promise<HourlySummary | null> {
  return runScheduledLinkCheck({ DB: testDb.d1 }, new Date(at), () =>
    Promise.resolve({
      links: {
        checked: 0,
        broken: 0,
        archived: 0,
        saveRequests: 0,
        errors: [],
      },
    }),
  );
}

/**
 * Runs the scheduled imports.
 * @param at When.
 * @returns The sources queued.
 */
async function imports(at: string): Promise<string[]> {
  const sent: { body: { sourceId?: string } }[] = [];
  const queue = {
    sendBatch: (batch: typeof sent) => {
      sent.push(...batch);
      return Promise.resolve();
    },
  } as unknown as Parameters<typeof runScheduledJobs>[0]["IMPORT_QUEUE"];
  await runScheduledJobs({ DB: testDb.d1, IMPORT_QUEUE: queue }, new Date(at));
  return sent.flatMap((m) => m.body.sourceId ?? []);
}

/**
 * A run's status and error.
 * @param id The run.
 * @returns The row.
 */
function outcome(id: string) {
  return createDb(testDb.d1)
    .selectFrom("job_run")
    .select(["status", "error", "finished_at"])
    .where("id", "=", id)
    .executeTakeFirst();
}

it("fails a link check that died, and runs the next one", async () => {
  const id = await deadLinkCheck();
  const next = "2026-12-23T16:30:00.000Z";
  expect(await linkCheck(next)).not.toBeNull();
  expect(await outcome(id)).toEqual({
    status: "failed",
    error: STUCK_RUN_ERROR,
    finished_at: next,
  });
});

it("leaves a link check alone until its deadline passes", async () => {
  const id = await deadLinkCheck();
  expect(await linkCheck(jobQuietDeadline("link_check", started))).toBeNull();
  expect(await outcome(id)).toMatchObject({ status: "running", error: null });
});

it("records a crash once D1 recovers from an overload", async () => {
  expect(await crashLinkCheck(2)).toBe(3);
  expect(await onlyRun()).toEqual({
    status: "failed",
    error: "The check crashed",
  });
});

it("runs the next link check after a crash that couldn't be recorded", async () => {
  expect(await crashLinkCheck(Infinity)).toBe(4);
  expect(await onlyRun()).toMatchObject({ status: "running" });
  expect(await linkCheck("2026-12-23T16:30:00.000Z")).not.toBeNull();
});

it("doesn't repeat a write D1 will never accept", async () => {
  expect(await crashLinkCheck(Infinity, "D1_ERROR: no such column")).toBe(1);
});

it("logs a scheduled run it skips", async () => {
  const warn = vi.spyOn(console, "warn").mockReturnValue();
  await deadLinkCheck();
  expect(await linkCheck("2026-12-23T15:31:00.000Z")).toBeNull();
  expect(warn).toHaveBeenCalledWith(
    "Skipped a scheduled run: another is active",
    LINK_CHECK_DEDUP_KEY,
  );
});

it("queues a source again once its last import has died", async () => {
  const id = await createJobRun(testDb.d1, {
    kind: "import",
    trigger: "schedule",
    targetId: source,
    dedupKey: jobDedupKeyForImport(source),
    queuedAt: started,
  });
  await claimJobRun(createDb(testDb.d1), id, started);
  expect(await imports("2026-12-23T15:35:00.000Z")).toEqual([]);
  expect(await imports("2026-12-23T18:00:00.000Z")).toEqual([source]);
  expect(await outcome(id)).toMatchObject({ status: "failed" });
});

it("doesn't restart a run that ended while its message waited", async () => {
  const db = createDb(testDb.d1);
  const id = await createJobRun(testDb.d1, {
    kind: "import",
    trigger: "schedule",
    targetId: source,
    dedupKey: jobDedupKeyForImport(source),
    queuedAt: started,
  });
  const late = "2026-12-23T18:00:00.000Z";
  expect(await imports(late)).toEqual([source]);
  expect(await claimJobRun(db, id, late)).toBe("terminal");
});
