import type { D1Database } from "@cloudflare/workers-types";
import { afterAll, beforeAll, describe, expect, test } from "vitest";

import {
  buildSaveSource,
  getBodyLastVerifiedAt,
  getSourceDetail,
  listSourceHealth,
  type Db,
  type ImportStatus,
  type SourceInput,
} from "./index.ts";
import { createTestDatabase } from "./testing.ts";

let db: Db;
let d1: D1Database;
let dispose: () => Promise<void>;

const bcc = "body_01m9nvzyrnf25txmsjrdjbrec4";
const hacc = "body_01m9nvzyrnf25txmtaj79548ze";
const now = "2026-12-12T00:00:00.000Z";

/**
 * Saves a source the way the admin API does.
 * @param input The source's fields, over defaults.
 * @param id The source to edit, if any.
 * @returns The source's ID.
 */
async function save(input: Partial<SourceInput>, id?: string): Promise<string> {
  const plan = buildSaveSource(
    db,
    {
      pluginId: "example",
      name: "Example",
      config: "{}",
      enabled: true,
      lookbackDays: 30,
      lookaheadDays: 60,
      alertAfterRuns: 3,
      expectsMeetings: true,
      titleRules: [],
      bodies: [],
      ...input,
    },
    { id, now },
  );
  await d1.batch(
    plan.statements.map((s) =>
      d1.prepare(s.sql).bind(...(s.parameters as unknown[])),
    ),
  );
  return plan.id;
}

/**
 * Records a finished run, newest last, and points the source at it.
 * @param sourceId The source.
 * @param status How it went.
 * @param minute Start minute, so runs order predictably.
 */
async function addRun(
  sourceId: string,
  status: ImportStatus,
  minute: number,
): Promise<void> {
  const id = `import_run_01m9pa00000000000000000${String(minute).padStart(3, "0")}`;
  const startedAt = `2026-12-10T10:${String(minute).padStart(2, "0")}:00.000Z`;
  await db
    .insertInto("import_run")
    .values({
      id,
      source_id: sourceId,
      trigger: "schedule",
      status,
      plugin_id: "example",
      plugin_version: "1.0.0",
      started_at: startedAt,
      finished_at: startedAt,
      meetings_listed: 3,
      errors: status === "succeeded" ? "[]" : '[{"ref":"m1","message":"boom"}]',
    })
    .execute();
  await db
    .updateTable("source")
    .set({
      last_run_id: id,
      ...(status === "succeeded"
        ? { last_success_run_id: id, last_success_at: startedAt }
        : {}),
    })
    .where("id", "=", sourceId)
    .execute();
}

let healthy: string;
let broken: string;

beforeAll(async () => {
  ({ db, d1, dispose } = await createTestDatabase());
  healthy = await save({
    name: "A healthy source",
    bodies: [{ scheme: "example:body", value: "bcc", bodyId: bcc }],
  });
  broken = await save({
    name: "Z broken source",
    bodies: [
      { scheme: "example:body", value: "bcc", bodyId: bcc },
      { scheme: "example:body", value: "hacc", bodyId: hacc },
    ],
  });
  await addRun(healthy, "succeeded", 1);
  await addRun(broken, "succeeded", 2);
  await addRun(broken, "failed", 3);
  await addRun(broken, "partial", 4);
});

afterAll(async () => {
  await dispose();
});

describe("listSourceHealth", () => {
  test("puts failing sources first with their recent failures", async () => {
    // The seeded real sources have no runs, so they sort after these two.
    const sources = await listSourceHealth(db);
    expect(sources.map((s) => s.name).slice(0, 2)).toEqual([
      "Z broken source",
      "A healthy source",
    ]);
    expect(sources[0]).toMatchObject({
      failing: true,
      recentFailures: 2,
      lastSuccessAt: "2026-12-10T10:02:00.000Z",
      lastRun: { status: "partial" },
    });
    expect(sources[0]?.bodies.map((b) => b.id).toSorted()).toEqual(
      [bcc, hacc].toSorted(),
    );
    expect(sources[1]).toMatchObject({ failing: false, recentFailures: 0 });
  });
});

describe("getSourceDetail", () => {
  test("returns settings, mappings and runs newest first", async () => {
    const detail = await getSourceDetail(db, broken);
    expect(detail).toMatchObject({ pluginId: "example", enabled: true });
    expect(detail?.bodies).toHaveLength(2);
    expect(detail?.runs.map((r) => r.status)).toEqual([
      "partial",
      "failed",
      "succeeded",
    ]);
    expect(detail?.runs[0]?.errors).toEqual([{ ref: "m1", message: "boom" }]);
  });

  test("returns nothing for unknown or malformed IDs", async () => {
    expect(await getSourceDetail(db, "nope")).toBeUndefined();
    expect(
      await getSourceDetail(db, "source_01m9pa0000000000000000000z"),
    ).toBeUndefined();
  });
});

describe("buildSaveSource", () => {
  test("saves more than one D1 statement of mappings atomically", async () => {
    const bodies = Array.from({ length: 26 }, (_, index) => ({
      scheme: "example:body",
      value: String(index),
      bodyId: hacc,
    }));
    const id = await save({ bodies });
    expect((await getSourceDetail(db, id))?.bodies).toHaveLength(26);
  });

  test("replaces an existing source's settings and mappings", async () => {
    await save(
      {
        name: "Renamed",
        config: '{"baseUrl":"https://example.org"}',
        enabled: false,
        bodies: [{ scheme: "example:body", value: "hacc", bodyId: hacc }],
      },
      healthy,
    );
    const detail = await getSourceDetail(db, healthy);
    expect(detail).toMatchObject({
      name: "Renamed",
      config: '{"baseUrl":"https://example.org"}',
      enabled: false,
      lastSuccessAt: "2026-12-10T10:01:00.000Z",
      bodies: [{ scheme: "example:body", value: "hacc", bodyId: hacc }],
    });
  });
});

describe("getBodyLastVerifiedAt", () => {
  test("is the latest success of any source mapped to the body", async () => {
    expect(await getBodyLastVerifiedAt(db, hacc)).toBe(
      "2026-12-10T10:02:00.000Z",
    );
  });

  test("is null for a body no source covers", async () => {
    expect(
      await getBodyLastVerifiedAt(db, "body_01m9pa0000000000000000000z"),
    ).toBeNull();
  });
});

test("conflicting saves roll back the entire source edit", async () => {
  const id = await save({
    bodies: [{ scheme: "test", value: "keep", bodyId: bcc }],
  });
  const source = await getSourceDetail(db, id);
  const edit = (section: "settings" | "mappings") => {
    const plan = buildSaveSource(
      db,
      { ...source!, bodies: [], enabled: false },
      { id, now, section, editVersion: 0 },
    );
    return d1.batch(
      plan.statements.map((s) => d1.prepare(s.sql).bind(...s.parameters)),
    );
  };
  await edit("settings");
  await expect(edit("mappings")).rejects.toThrow("Stale source edit");
  expect(await getSourceDetail(db, id)).toMatchObject({
    enabled: false,
    editVersion: 1,
    bodies: [{ value: "keep" }],
  });
});
