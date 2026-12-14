/**
 * Large sources must stay within D1's limit of 100 bound parameters per
 * statement. The test database enforces that limit, as production does.
 */
import examplePlugin from "@pma/source-example";
import type { SourcePlugin } from "@pma/source-sdk";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { runImport } from "./run.ts";
import {
  createHarness,
  DECEMBER,
  editResponse,
  type Harness,
} from "./test-harness.ts";

const MEETING_101 = "https://meetings.example.gov/api/meetings/101";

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
 * The example plugin, with a listing read from many pages, like a portal
 * that pages its results.
 * @param pages How many raw payloads the listing returns.
 * @returns The plugin.
 */
function pagedPlugin(pages: number): SourcePlugin<unknown> {
  const plugin = examplePlugin as SourcePlugin<unknown>;
  return Object.assign(Object.create(plugin) as SourcePlugin<unknown>, {
    listMeetings: async (...args: Parameters<typeof plugin.listMeetings>) => {
      const result = await plugin.listMeetings(...args);
      const extra = Array.from({ length: pages - 1 }, (_, page) => ({
        url: `https://meetings.example.gov/api/meetings?page=${page + 2}`,
        mediaType: "application/json",
        body: "[]",
      }));
      return { ...result, raw: [...(result.raw ?? []), ...extra] };
    },
  });
}

describe("D1 parameter limit", () => {
  it("stores a listing read from many pages", async () => {
    const summary = await importDecember([pagedPlugin(40)]);
    expect(summary).toMatchObject({ status: "succeeded", meetingsListed: 5 });
    const rows = await h.db
      .selectFrom("raw_payload")
      .select("id")
      .where("ref", "is", null)
      .execute();
    expect(rows).toHaveLength(40);
  });

  it("updates and then removes a long agenda", async () => {
    editResponse(h, MEETING_101, (body) => {
      body.agenda = Array.from({ length: 150 }, (_, i) => ({
        id: 9000 + i,
        number: String(i + 1),
        title: `Item ${i + 1}`,
        description: null,
        fileNumber: null,
        attachments: [],
      }));
    });
    expect(await importDecember()).toMatchObject({ meetingsFailed: 0 });
    // The second run loads locks for all 150 items.
    expect(await importDecember()).toMatchObject({ meetingsFailed: 0 });
    editResponse(h, MEETING_101, (body) => {
      body.agenda = [];
    });
    expect(await importDecember()).toMatchObject({
      status: "succeeded",
      meetingsFailed: 0,
    });
    const items = await h.db
      .selectFrom("agenda_item as i")
      .innerJoin("meeting as m", "m.id", "i.meeting_id")
      .select("i.id")
      .where("m.source_ref", "=", "101")
      .execute();
    expect(items).toHaveLength(0);
  }, 30_000);
});
