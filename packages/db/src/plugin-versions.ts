/**
 * Plugin code saved in the admin editor (`plugin_version`): listing,
 * saving drafts, test reports, and switching which version runs. The ingest
 * Worker runs the active version in a sandbox; with none, a plugin runs the
 * bundle built from the repository.
 */
import type { CompiledQuery } from "kysely";

import type { Db } from "./index.ts";
import type { PluginVersionStatus } from "./schema-imports.ts";
import { newTypeId } from "./typeid.ts";

/** A plugin ID: kebab-case, like a plugin package's name. */
export const pluginIdPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/u;

/** One saved version, without its code. */
export interface PluginVersionRow {
  id: string;
  pluginId: string;
  version: string;
  sha256: string;
  status: PluginVersionStatus;
  note: string | null;
  createdAt: string;
  activatedAt: string | null;
  /** The last test run, as saved JSON, or null. */
  testReport: unknown;
}

/** A plugin with code saved in the editor. */
export interface SavedPlugin {
  pluginId: string;
  versions: number;
  /** The version running, or null when the repository bundle runs. */
  activeVersion: string | null;
}

/**
 * Parses a stored JSON report.
 * @param text The column's value.
 * @returns The report, or null.
 */
function parseReport(text: string | null): unknown {
  return text === null ? null : (JSON.parse(text) as unknown);
}

/**
 * Plugins with versions saved in the editor.
 * @param db The database.
 * @returns One entry per plugin, by ID.
 */
export async function listSavedPlugins(db: Db): Promise<SavedPlugin[]> {
  const rows = await db
    .selectFrom("plugin_version")
    .select(["plugin_id", "version", "status"])
    .orderBy("plugin_id")
    .execute();
  const byId = new Map<string, SavedPlugin>();
  for (const row of rows) {
    const entry = byId.get(row.plugin_id) ?? {
      pluginId: row.plugin_id,
      versions: 0,
      activeVersion: null,
    };
    entry.versions += 1;
    if (row.status === "active") entry.activeVersion = row.version;
    byId.set(row.plugin_id, entry);
  }
  return [...byId.values()];
}

/**
 * A plugin's saved versions, newest first.
 * @param db The database.
 * @param pluginId The plugin.
 * @returns Its versions, without code.
 */
export async function listPluginVersions(
  db: Db,
  pluginId: string,
): Promise<PluginVersionRow[]> {
  const rows = await db
    .selectFrom("plugin_version")
    .select([
      "id",
      "plugin_id as pluginId",
      "version",
      "sha256",
      "status",
      "note",
      "created_at as createdAt",
      "activated_at as activatedAt",
      "test_report",
    ])
    .where("plugin_id", "=", pluginId)
    .orderBy("created_at", "desc")
    .orderBy("id", "desc")
    .execute();
  return rows.map(({ test_report: report, ...row }) =>
    Object.assign(row, { testReport: parseReport(report) }),
  );
}

/**
 * One saved version with its code.
 * @param db The database.
 * @param pluginId The plugin it must belong to.
 * @param id The version's ID.
 * @returns The version, or undefined.
 */
export async function getPluginVersion(
  db: Db,
  pluginId: string,
  id: string,
): Promise<(PluginVersionRow & { code: string }) | undefined> {
  const row = await db
    .selectFrom("plugin_version")
    .select([
      "id",
      "plugin_id as pluginId",
      "version",
      "sha256",
      "status",
      "note",
      "created_at as createdAt",
      "activated_at as activatedAt",
      "test_report",
      "code",
    ])
    .where("plugin_id", "=", pluginId)
    .where("id", "=", id)
    .executeTakeFirst();
  if (!row) return undefined;
  const { test_report: report, ...rest } = row;
  return { ...rest, testReport: parseReport(report) };
}

/**
 * Saves code as a draft version, or finds the version that already has
 * exactly this code.
 * @param db The database.
 * @param input What to save; `version` is what the code declares.
 * @param input.pluginId The plugin.
 * @param input.version The version the code declares.
 * @param input.code The module's source.
 * @param input.sha256 Its hex SHA-256.
 * @param input.note What changed.
 * @param input.createdBy The admin's user ID.
 * @returns The version's ID, and whether it was new.
 */
export async function savePluginDraft(
  db: Db,
  input: {
    pluginId: string;
    version: string;
    code: string;
    sha256: string;
    note: string | null;
    createdBy: string | null;
  },
): Promise<{ id: string; created: boolean }> {
  const existing = await db
    .selectFrom("plugin_version")
    .select("id")
    .where("plugin_id", "=", input.pluginId)
    .where("sha256", "=", input.sha256)
    .executeTakeFirst();
  if (existing) return { id: existing.id, created: false };
  const id = newTypeId("plugin_version");
  await db
    .insertInto("plugin_version")
    .values({
      id,
      plugin_id: input.pluginId,
      version: input.version,
      code: input.code,
      sha256: input.sha256,
      note: input.note,
      created_by: input.createdBy,
    })
    .execute();
  return { id, created: true };
}

/**
 * Saves the outcome of a test run on a version.
 * @param db The database.
 * @param id The version.
 * @param report The report, stored as JSON.
 */
export async function saveTestReport(
  db: Db,
  id: string,
  report: unknown,
): Promise<void> {
  await db
    .updateTable("plugin_version")
    .set({ test_report: JSON.stringify(report) })
    .where("id", "=", id)
    .execute();
}

/**
 * Statements that make one version the one that runs, retiring the one
 * before. Run them in one batch.
 * @param db The database.
 * @param pluginId The plugin.
 * @param id The version to run.
 * @param now The time, ISO 8601.
 * @returns The statements.
 */
export function buildActivatePluginVersion(
  db: Db,
  pluginId: string,
  id: string,
  now: string,
): CompiledQuery[] {
  return [
    ...buildDeactivatePlugin(db, pluginId),
    db
      .updateTable("plugin_version")
      .set({ status: "active", activated_at: now })
      .where("plugin_id", "=", pluginId)
      .where("id", "=", id)
      .compile(),
  ];
}

/**
 * Statements that retire a plugin's active version, so the repository
 * bundle (if any) runs again.
 * @param db The database.
 * @param pluginId The plugin.
 * @returns The statements.
 */
export function buildDeactivatePlugin(
  db: Db,
  pluginId: string,
): CompiledQuery[] {
  return [
    db
      .updateTable("plugin_version")
      .set({ status: "retired" })
      .where("plugin_id", "=", pluginId)
      .where("status", "=", "active")
      .compile(),
  ];
}
