import { getMeeting, listBodyMeetings } from "@pma/db";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { replayImport, runImport } from "./run.ts";
import {
  BODIES,
  createHarness,
  DECEMBER,
  type Harness,
} from "./test-harness.ts";

let h: Harness;

beforeEach(async () => {
  h = await createHarness();
});

afterEach(async () => {
  await h.dispose();
});

/**
 * Runs a manual import of December.
 * @returns The run's summary.
 */
async function importDecember() {
  return await runImport(h.deps(), {
    sourceId: h.sourceId,
    trigger: "manual",
    range: DECEMBER,
  });
}

/**
 * Finds the meeting the example plugin calls `ref`.
 * @param ref The plugin's meeting ref.
 * @returns The meeting's ID.
 */
async function meetingId(ref: string): Promise<string> {
  const row = await h.db
    .selectFrom("meeting")
    .select("id")
    .where("source_ref", "=", ref)
    .executeTakeFirstOrThrow();
  return row.id;
}

it("does not contact a publisher if a queued source was disabled", async () => {
  await h.db
    .updateTable("source")
    .set({ enabled: 0 })
    .where("id", "=", h.sourceId)
    .execute();
  await expect(importDecember()).rejects.toThrow("Source is disabled");
  expect(h.blobs.size).toBe(0);
});

describe("runImport", () => {
  it("makes the example plugin's meetings appear on body and meeting pages", async () => {
    const summary = await importDecember();
    expect(summary).toMatchObject({
      status: "succeeded",
      meetingsListed: 5,
      meetingsCreated: 5,
      meetingsFailed: 0,
      errors: [],
    });
    const council = await listBodyMeetings(h.db, BODIES.council, h.now);
    expect(council.past.map((m) => m.title)).toContain(
      "City Council and Urban Renewal Agency Regular Session",
    );
    const joint = await getMeeting(h.db, await meetingId("101"));
    expect(joint?.bodies.map((b) => b.id)).toStrictEqual([
      BODIES.council,
      BODIES.ura,
    ]);
    expect(joint?.agendaItems).toHaveLength(4);
    expect(joint?.artifacts).toHaveLength(7);
  });

  it("links an executive session to its ORS 192.660 authority", async () => {
    await importDecember();
    const executive = await getMeeting(h.db, await meetingId("105"));
    expect(executive?.closedAuthorities).toMatchObject([
      { citedText: "ORS 192.660(2)(e)", citation: "ORS 192.660(2)(e)" },
    ]);
  });

  it("keeps every raw payload in R2 with a row per payload", async () => {
    const summary = await importDecember();
    const rows = await h.db
      .selectFrom("raw_payload")
      .select(["r2_key", "url"])
      .where("import_run_id", "=", summary.runId)
      .execute();
    expect(rows).toHaveLength(6);
    expect(rows.every((r) => h.blobs.has(r.r2_key))).toBe(true);
  });
});

describe("runImport, run records", () => {
  it("records the run and the source's last success", async () => {
    const summary = await importDecember();
    const source = await h.db
      .selectFrom("source")
      .select(["last_run_id", "last_success_run_id"])
      .where("id", "=", h.sourceId)
      .executeTakeFirstOrThrow();
    expect(source).toStrictEqual({
      last_run_id: summary.runId,
      last_success_run_id: summary.runId,
    });
  });
});

describe("runImport, run again", () => {
  it("updates rather than duplicates on a second run, and adds no versions", async () => {
    await importDecember();
    const again = await importDecember();
    expect(again).toMatchObject({
      status: "succeeded",
      meetingsCreated: 0,
      meetingsUpdated: 5,
      versionsAdded: 0,
    });
    const count = await h.db
      .selectFrom("meeting")
      .select((eb) => eb.fn.countAll<number>().as("n"))
      .where("source_id", "=", h.sourceId)
      .executeTakeFirstOrThrow();
    expect(count.n).toBe(5);
  });

  it("links a rescheduled meeting once its replacement is imported", async () => {
    await importDecember();
    await importDecember();
    const moved = await getMeeting(h.db, await meetingId("103"));
    expect(moved?.rescheduledTo?.id).toBe(await meetingId("104"));
  });

  it("fails the run, keeping the last success, when listing fails", async () => {
    const first = await importDecember();
    h.responses.clear();
    const failed = await importDecember();
    expect(failed.status).toBe("failed");
    const source = await h.db
      .selectFrom("source")
      .select("last_success_run_id")
      .where("id", "=", h.sourceId)
      .executeTakeFirstOrThrow();
    expect(source.last_success_run_id).toBe(first.runId);
  });
});

describe("replayImport", () => {
  it("parses a run's saved payloads again without fetching", async () => {
    const first = await importDecember();
    h.responses.clear();
    const replay = await replayImport(h.deps(), first.runId);
    expect(replay).toMatchObject({
      status: "succeeded",
      meetingsListed: 5,
      meetingsUpdated: 5,
    });
    const run = await h.db
      .selectFrom("import_run")
      .select(["trigger", "replay_of_id"])
      .where("id", "=", replay.runId)
      .executeTakeFirstOrThrow();
    expect(run).toStrictEqual({ trigger: "replay", replay_of_id: first.runId });
  });
});

describe("runImport, time budget", () => {
  it("leaves the rest for the next run when time runs out", async () => {
    const deps = Object.assign(h.deps(), { timeBudgetMs: 0 });
    const summary = await runImport(deps, {
      sourceId: h.sourceId,
      trigger: "schedule",
      range: DECEMBER,
    });
    expect(summary).toMatchObject({
      status: "partial",
      meetingsListed: 5,
      meetingsCreated: 0,
      meetingsDeferred: 5,
    });
    const finished = await importDecember();
    expect(finished).toMatchObject({ status: "succeeded", meetingsCreated: 5 });
  });
});
