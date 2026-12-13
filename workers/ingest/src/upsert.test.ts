import { buildSavePressItem, listPressCoverage } from "@pma/db";
import examplePlugin from "@pma/source-example";
import type { SourcePlugin } from "@pma/source-sdk";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { runImport } from "./run.ts";
import {
  BODIES,
  createHarness,
  DECEMBER,
  editResponse,
  type Harness,
} from "./test-harness.ts";
import { parseCitations } from "./upsert.ts";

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
 * Reads a meeting the example plugin calls `ref`.
 * @param ref The plugin's meeting ref.
 * @returns Its stored row, if any.
 */
async function storedMeeting(ref: string) {
  return await h.db
    .selectFrom("meeting")
    .select(["id", "title"])
    .where("source_ref", "=", ref)
    .executeTakeFirst();
}

describe("locked fields", () => {
  it("keeps a locked value and holds the new one for review", async () => {
    await importDecember();
    const { id } = await h.db
      .selectFrom("meeting")
      .select("id")
      .where("source_ref", "=", "101")
      .executeTakeFirstOrThrow();
    await h.db
      .insertInto("field_provenance")
      .values({
        record_id: id,
        field: "title",
        set_by: "moderator",
        setter_id: "moderator",
        locked: 1,
      })
      .execute();
    editResponse(h, MEETING_101, (body) => {
      body.title = "Renamed upstream";
    });
    await importDecember();
    expect((await storedMeeting("101"))?.title).toBe(
      "City Council and Urban Renewal Agency Regular Session",
    );
    const provenance = await h.db
      .selectFrom("field_provenance")
      .select("pending_value")
      .where("record_id", "=", id)
      .executeTakeFirstOrThrow();
    expect(provenance.pending_value).toBe(JSON.stringify("Renamed upstream"));
  });

  it("writes unlocked changes", async () => {
    await importDecember();
    editResponse(h, MEETING_101, (body) => {
      body.title = "Renamed upstream";
    });
    await importDecember();
    expect((await storedMeeting("101"))?.title).toBe("Renamed upstream");
  });
});

describe("failures", () => {
  it("skips meetings of bodies the source doesn't map", async () => {
    await h.db
      .deleteFrom("source_body")
      .where("source_id", "=", h.sourceId)
      .where("value", "=", "planning")
      .execute();
    const summary = await importDecember();
    expect(summary).toMatchObject({
      status: "succeeded",
      meetingsCreated: 2,
      meetingsSkipped: 3,
      meetingsFailed: 0,
    });
    expect(await storedMeeting("102")).toBeUndefined();
  });
});

describe("unmapped bodies in joint meetings", () => {
  it("drops an unmapped body from a joint meeting", async () => {
    await h.db
      .deleteFrom("source_body")
      .where("source_id", "=", h.sourceId)
      .where("value", "=", "ura")
      .execute();
    await importDecember();
    const bodies = await h.db
      .selectFrom("meeting_body as mb")
      .innerJoin("meeting as m", "m.id", "mb.meeting_id")
      .select("mb.body_id")
      .where("m.source_ref", "=", "101")
      .execute();
    expect(bodies).toStrictEqual([{ body_id: BODIES.council }]);
  });

  it("stores nothing for invalid output but keeps its raw payload", async () => {
    const broken: SourcePlugin<unknown> = Object.assign(
      Object.create(examplePlugin) as SourcePlugin<unknown>,
      {
        getMeeting: async () => {
          const raw = {
            url: MEETING_101,
            mediaType: "application/json",
            body: "{}",
          };
          return await Promise.resolve({ meeting: { title: "" }, raw: [raw] });
        },
      },
    );
    const summary = await importDecember([broken]);
    expect(summary).toMatchObject({ status: "failed", meetingsFailed: 5 });
    expect(await storedMeeting("101")).toBeUndefined();
    const kept = await h.db
      .selectFrom("raw_payload")
      .select("ref")
      .where("import_run_id", "=", summary.runId)
      .where("ref", "=", "101")
      .execute();
    expect(kept).toHaveLength(1);
  });
});

/**
 * Adds the admin who links press coverage.
 * @returns Nothing.
 */
async function addAdmin(): Promise<void> {
  await h.db
    .insertInto("auth_user")
    .values({
      id: "admin",
      name: "Admin",
      email: "admin@example.org",
      created_at: "2026-12-01T00:00:00Z",
      updated_at: "2026-12-01T00:00:00Z",
    })
    .execute();
}

describe("removed agenda items", () => {
  it("moves their press coverage to the meeting", async () => {
    await importDecember();
    const meeting = await storedMeeting("101");
    const item = await h.db
      .selectFrom("agenda_item")
      .select("id")
      .where("meeting_id", "=", meeting!.id)
      .where("title", "=", "Call to Order")
      .executeTakeFirstOrThrow();
    await addAdmin();
    const plan = await buildSavePressItem(
      h.db,
      {
        url: "https://news.example.org/council",
        headline: "Council opens session",
        outlet: "Example News",
        author: null,
        publishedOn: "2026-12-11",
        archiveUrl: null,
        targets: [item.id],
      },
      { userId: "admin", now: "2026-12-12T00:00:00Z" },
    );
    await h.d1.batch(
      plan.statements.map((s) =>
        h.d1.prepare(s.sql).bind(...(s.parameters as unknown[])),
      ),
    );

    editResponse(h, MEETING_101, (body) => {
      body.agenda = (body.agenda as { id: number }[]).filter(
        (i) => i.id !== 9001,
      );
    });
    await importDecember();

    const coverage = await listPressCoverage(h.db, meeting!.id);
    expect(coverage).toMatchObject([
      { headline: "Council opens session", agendaItems: [] },
    ]);
  });
});

describe("parseCitations", () => {
  it.each([
    ["ORS 192.660(2)(e)", ["ORS 192.660(2)(e)"]],
    [
      "ORS 192.660 (2)(E) and ORS 192.660(2)(h)",
      ["ORS 192.660(2)(e)", "ORS 192.660(2)(h)"],
    ],
    ["pending litigation", []],
  ])("normalizes %j", (text, expected) => {
    expect(parseCitations(text)).toStrictEqual(expected);
  });
});

describe("the same meeting from two sources", () => {
  it("is matched by convening body and start, not duplicated", async () => {
    await h.db
      .insertInto("meeting")
      .values({
        id: "meeting_01m9nx1hnafqv8dves3c34zq0n",
        title: "Regular Session",
        status: "scheduled",
        start_at: "2026-12-02T03:00:00Z",
        time_zone: "America/Los_Angeles",
      })
      .execute();
    await h.db
      .insertInto("meeting_body")
      .values({
        meeting_id: "meeting_01m9nx1hnafqv8dves3c34zq0n",
        body_id: BODIES.council,
        position: 0,
      })
      .execute();
    const summary = await importDecember();
    expect(summary.meetingsUpdated).toBe(1);
    expect(await storedMeeting("101")).toStrictEqual({
      id: "meeting_01m9nx1hnafqv8dves3c34zq0n",
      title: "City Council and Urban Renewal Agency Regular Session",
    });
  });
});
