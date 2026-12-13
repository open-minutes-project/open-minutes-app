import { afterAll, beforeAll, describe, expect, test } from "vitest";

import {
  decideAlert,
  evaluateSourceAlert,
  markAlertNotified,
  newTypeId,
  runHealth,
  type Db,
  type ImportStatus,
} from "./index.ts";
import { createTestDatabase } from "./testing.ts";

describe("runHealth", () => {
  test("classifies failed, empty and partial runs", () => {
    expect(runHealth({ status: "failed", meetingsListed: 0 }, true)).toBe(
      "failed",
    );
    expect(runHealth({ status: "succeeded", meetingsListed: 0 }, true)).toBe(
      "empty",
    );
    expect(runHealth({ status: "succeeded", meetingsListed: 0 }, false)).toBe(
      "ok",
    );
    expect(runHealth({ status: "partial", meetingsListed: 4 }, true)).toBe(
      "ok",
    );
  });
});

describe("decideAlert", () => {
  const open = { id: "a", kind: "failing" as const, notified: true };

  test("opens only after N problem runs in a row", () => {
    expect(decideAlert(["failed", "failed"], 3, null)).toStrictEqual({
      action: "none",
    });
    expect(decideAlert(["failed", "ok", "failed"], 3, null).action).toBe(
      "none",
    );
    expect(decideAlert(["failed", "empty", "empty"], 3, null)).toStrictEqual({
      action: "open",
      kind: "failing",
    });
    expect(decideAlert(["empty", "empty"], 2, null)).toStrictEqual({
      action: "open",
      kind: "empty",
    });
  });

  test("doesn't repeat an alert that was sent, but retries one that wasn't", () => {
    expect(decideAlert(["failed", "failed", "failed"], 3, open).action).toBe(
      "none",
    );
    expect(
      decideAlert(["failed"], 3, { ...open, notified: false }).action,
    ).toBe("retry");
  });

  test("resolves an open alert after a healthy run", () => {
    expect(decideAlert(["ok", "failed"], 3, open)).toStrictEqual({
      action: "resolve",
      alert: open,
    });
    expect(decideAlert([], 3, open).action).toBe("none");
  });
});

let db: Db;
let dispose: () => Promise<void>;
let sourceId: string;
let clock = 0;

beforeAll(async () => {
  ({ db, dispose } = await createTestDatabase());
  sourceId = newTypeId("source");
  await db
    .insertInto("source")
    .values({
      id: sourceId,
      plugin_id: "example",
      name: "Example",
      alert_after_runs: 2,
    })
    .execute();
});

afterAll(async () => {
  await dispose();
});

/**
 * Records a finished run.
 * @param status How it went.
 * @param listed Meetings it listed.
 * @returns The run's ID.
 */
async function run(status: ImportStatus, listed = 3): Promise<string> {
  const id = newTypeId("import_run");
  clock += 1;
  await db
    .insertInto("import_run")
    .values({
      id,
      source_id: sourceId,
      trigger: "schedule",
      status,
      plugin_id: "example",
      plugin_version: "1",
      started_at: new Date(Date.UTC(2026, 11, 12, clock)).toISOString(),
      meetings_listed: listed,
      errors: status === "failed" ? '[{"message":"HTTP 503"}]' : "[]",
    })
    .execute();
  return id;
}

describe("evaluateSourceAlert", () => {
  test("opens once, stays quiet while notified, and resolves", async () => {
    const now = "2026-12-13T00:00:00.000Z";
    expect(await evaluateSourceAlert(db, await run("failed"), now)).toBeNull();
    const opened = await evaluateSourceAlert(db, await run("failed"), now);
    expect(opened).toMatchObject({
      change: "opened",
      kind: "failing",
      source: { id: sourceId, name: "Example" },
      runs: [{ firstError: "HTTP 503" }, { firstError: "HTTP 503" }],
    });
    const retry = await evaluateSourceAlert(db, await run("failed"), now);
    expect(retry).toMatchObject({ change: "retry", alertId: opened?.alertId });
    await markAlertNotified(db, opened!.alertId, now);
    expect(await evaluateSourceAlert(db, await run("failed"), now)).toBeNull();
    const resolved = await evaluateSourceAlert(db, await run("succeeded"), now);
    expect(resolved).toMatchObject({ change: "resolved" });
    const alerts = await db.selectFrom("source_alert").selectAll().execute();
    expect(alerts).toHaveLength(1);
    expect(alerts[0]?.resolved_at).toBe(now);
  });

  test("opens an empty alert when a source keeps listing nothing", async () => {
    await run("succeeded", 0);
    const change = await evaluateSourceAlert(
      db,
      await run("succeeded", 0),
      "2026-12-14T00:00:00.000Z",
    );
    expect(change).toMatchObject({ change: "opened", kind: "empty" });
  });
});
