import type { D1Database } from "@cloudflare/workers-types";
import type { CompiledQuery } from "kysely";
import { afterAll, beforeAll, describe, expect, test } from "vitest";

import {
  buildActivatePluginVersion,
  buildDeactivatePlugin,
  getPluginVersion,
  listPluginVersions,
  listSavedPlugins,
  savePluginDraft,
  saveTestReport,
  type Db,
} from "./index.ts";
import { createTestDatabase } from "./testing.ts";

let db: Db;
let d1: D1Database;
let dispose: () => Promise<void>;

beforeAll(async () => {
  ({ db, d1, dispose } = await createTestDatabase());
});

afterAll(async () => {
  await dispose();
});

/**
 * Runs statements in one batch.
 * @param statements The statements.
 */
async function run(statements: CompiledQuery[]): Promise<void> {
  await d1.batch(
    statements.map((s) =>
      d1.prepare(s.sql).bind(...(s.parameters as unknown[])),
    ),
  );
}

/**
 * Saves a draft of the `town-site` plugin.
 * @param code The code.
 * @returns The version's ID.
 */
async function draft(code: string): Promise<string> {
  const saved = await savePluginDraft(db, {
    pluginId: "town-site",
    version: "1.0.0",
    code,
    sha256: code.padEnd(64, "0"),
    note: null,
    createdBy: null,
  });
  return saved.id;
}

describe("plugin versions", () => {
  test("save once per code, and switch which one runs", async () => {
    const first = await draft("a");
    expect(await draft("a")).toBe(first);
    const second = await draft("b");

    await run(buildActivatePluginVersion(db, "town-site", first, "2026-12-13"));
    await run(
      buildActivatePluginVersion(db, "town-site", second, "2026-12-14"),
    );
    const statuses = await listPluginVersions(db, "town-site");
    expect(statuses.map((v) => [v.id, v.status])).toStrictEqual([
      [second, "active"],
      [first, "retired"],
    ]);
    expect(await listSavedPlugins(db)).toStrictEqual([
      { pluginId: "town-site", versions: 2, activeVersion: "1.0.0" },
    ]);

    await run(buildDeactivatePlugin(db, "town-site"));
    expect((await listSavedPlugins(db))[0]?.activeVersion).toBeNull();
  });

  test("keep test reports and refuse code edits", async () => {
    const id = await draft("c");
    await saveTestReport(db, id, { ok: true });
    const version = await getPluginVersion(db, "town-site", id);
    expect(version).toMatchObject({ code: "c", testReport: { ok: true } });
    await expect(
      db
        .updateTable("plugin_version")
        .set({ code: "d" })
        .where("id", "=", id)
        .execute(),
    ).rejects.toThrow(/immutable/u);
  });
});
