import examplePlugin from "@pma/source-example";
import type { SourcePlugin } from "@pma/source-sdk";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { runImport } from "./run.ts";
import { createHarness, DECEMBER, type Harness } from "./test-harness.ts";

let h: Harness;

beforeEach(async () => {
  h = await createHarness();
});

afterEach(async () => {
  await h.dispose();
});

/**
 * Runs a manual import of December.
 * @param plugins Plugins to run with, if not the example plugin.
 * @returns The run's summary.
 */
async function importDecember(plugins?: SourcePlugin<unknown>[]) {
  return await runImport(h.deps(plugins), {
    sourceId: h.sourceId,
    trigger: "manual",
    range: DECEMBER,
  });
}

/**
 * The example plugin, for a publisher that gives no start time for one meeting.
 * @param ref That meeting's ref.
 * @returns The plugin.
 */
function withoutStartTime(ref: string): SourcePlugin<unknown> {
  const plugin = examplePlugin as SourcePlugin<unknown>;
  return Object.assign(Object.create(plugin) as SourcePlugin<unknown>, {
    getMeeting: async (...args: Parameters<typeof plugin.getMeeting>) => {
      const result = await plugin.getMeeting(...args);
      const { end: _, ...meeting } = result.meeting;
      return args[1] === ref
        ? {
            ...result,
            meeting: {
              ...meeting,
              start: "2026-12-03T08:00:00Z",
              startTimeUnknown: true,
            },
          }
        : result;
    },
  });
}

/**
 * Reads the stored start of meeting 101.
 * @returns Its start.
 */
async function start() {
  return await h.db
    .selectFrom("meeting")
    .select(["id", "start_at", "start_time_unknown"])
    .where("source_ref", "=", "101")
    .executeTakeFirstOrThrow();
}

describe("unknown start times", () => {
  it("are marked until the publisher gives one", async () => {
    await importDecember([withoutStartTime("101")]);
    expect(await start()).toMatchObject({
      start_at: "2026-12-03T08:00:00Z",
      start_time_unknown: 1,
    });
    await importDecember();
    expect((await start()).start_time_unknown).toBe(0);
  });

  it("don't replace one a person gave", async () => {
    await importDecember();
    const { id, start_at } = await start();
    await h.db
      .insertInto("field_provenance")
      .values({
        record_id: id,
        field: "start_at",
        set_by: "moderator",
        setter_id: "moderator",
        locked: 1,
      })
      .execute();
    await importDecember([withoutStartTime("101")]);
    expect(await start()).toEqual({ id, start_at, start_time_unknown: 0 });
  });
});
